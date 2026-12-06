import { Request, Response } from 'express';
import { QuizModel } from '../models/Quiz.model.js';
import { QuestionModel } from '../models/Question.model.js';
import { QuizAttemptModel } from '../models/QuizAttempt.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const QuizController = {
  listQuizzes: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    const filter: Record<string, unknown> = {};

    if (!isAdmin) {
      const enrollments = await EnrollmentModel.find({
        student: req.user!.id,
        status: { $in: ['active', 'completed'] }
      })
        .select('course')
        .lean();
      filter.course = { $in: enrollments.map((e) => e.course) };
      filter.isPublished = true;
    } else if (req.query.courseId) {
      filter.course = req.query.courseId;
    }

    const quizzes = await QuizModel.find(filter)
      .populate('course', 'title slug')
      .populate('module', 'title')
      .sort({ createdAt: -1 })
      .lean();

    if (!isAdmin) {
      const attempts = await QuizAttemptModel.find({ student: req.user!.id })
        .sort({ submittedAt: -1 })
        .lean();
      const attemptMap = new Map<string, any[]>();
      for (const att of attempts) {
        const key = String(att.quiz);
        attemptMap.set(key, [...(attemptMap.get(key) || []), att]);
      }

      const items = quizzes.map((q) => {
        const list = attemptMap.get(String(q._id)) || [];
        return {
          ...q,
          attemptsCount: list.length,
          bestScorePercent:
            list.length > 0 ? Math.max(...list.map((x) => x.percentage || 0)) : null,
          latestAttempt: list[0] || null
        };
      });
      return res.json({ success: true, items });
    }

    return res.json({ success: true, items: quizzes });
  }),

  // Fetch quiz with questions (hides correctOptionId for students)
  getQuizDetail: asyncHandler(async (req: Request, res: Response) => {
    const quiz = await QuizModel.findById(req.params.id).populate('course', 'title').lean();
    if (!quiz) throw new ApiError(404, 'Quiz not found.');

    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    if (!isAdmin) {
      const enrollment = await EnrollmentModel.findOne({
        student: req.user!.id,
        course: (quiz.course as any)._id || quiz.course,
        status: { $in: ['active', 'completed'] }
      }).lean();
      if (!enrollment) {
        throw new ApiError(403, 'Enroll in the course to access this quiz.');
      }
    }

    const questionsQuery = QuestionModel.find({ quiz: quiz._id }).sort({ order: 1 });
    if (isAdmin) {
      questionsQuery.select('+correctOptionId');
    }
    const questions = await questionsQuery.lean();

    res.json({ success: true, quiz, questions });
  }),

  createQuiz: asyncHandler(async (req: Request, res: Response) => {
    const { questions, ...quizData } = req.body;
    const quiz = await QuizModel.create({
      ...quizData,
      questionsCount: Array.isArray(questions) ? questions.length : 0,
      createdBy: req.user!.id
    });

    if (Array.isArray(questions) && questions.length > 0) {
      await QuestionModel.insertMany(
        questions.map((q, idx) => ({
          ...q,
          quiz: quiz._id,
          order: q.order || idx + 1
        }))
      );
    }

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'QUIZ_CREATE',
      resourceType: 'Quiz',
      resourceId: String(quiz._id)
    });

    res.status(201).json({ success: true, quiz });
  }),

  deleteQuiz: asyncHandler(async (req: Request, res: Response) => {
    const quiz = await QuizModel.findByIdAndDelete(req.params.id).lean();
    if (!quiz) throw new ApiError(404, 'Quiz not found.');
    await QuestionModel.deleteMany({ quiz: req.params.id });
    await QuizAttemptModel.deleteMany({ quiz: req.params.id });
    res.json({ success: true, message: 'Quiz deleted.' });
  }),

  // Student submits quiz answers -> backend calculates & verifies score
  submitQuizAttempt: asyncHandler(async (req: Request, res: Response) => {
    const quiz = await QuizModel.findById(req.params.id).lean();
    if (!quiz) throw new ApiError(404, 'Quiz not found.');

    const existingAttemptsCount = await QuizAttemptModel.countDocuments({
      quiz: quiz._id,
      student: req.user!.id
    });
    if (existingAttemptsCount >= quiz.maxAttempts) {
      throw new ApiError(
        400,
        `Maximum allowed attempts (${quiz.maxAttempts}) reached for this quiz.`
      );
    }

    const questions = await QuestionModel.find({ quiz: quiz._id })
      .select('+correctOptionId')
      .lean();
    if (questions.length === 0) {
      throw new ApiError(400, 'Quiz contains no questions yet.');
    }

    const answerInputMap = new Map<string, string>(
      (req.body.answers || []).map((a: any) => [String(a.questionId), String(a.selectedOptionId)])
    );

    let score = 0;
    let totalPoints = 0;
    const gradedAnswers = questions.map((q) => {
      const selected = answerInputMap.get(String(q._id)) || '';
      const isCorrect = selected === q.correctOptionId;
      const pts = q.points || 1;
      totalPoints += pts;
      if (isCorrect) score += pts;
      return {
        question: q._id,
        selectedOptionId: selected,
        isCorrect,
        pointsAwarded: isCorrect ? pts : 0,
        correctOptionId: q.correctOptionId,
        explanation: q.explanation
      };
    });

    const percentage = totalPoints > 0 ? Math.round((score / totalPoints) * 100) : 0;
    const passed = percentage >= quiz.passingPercentage;

    const attempt = await QuizAttemptModel.create({
      quiz: quiz._id,
      course: quiz.course,
      student: req.user!.id,
      answers: gradedAnswers.map(({ question, selectedOptionId, isCorrect, pointsAwarded }) => ({
        question,
        selectedOptionId,
        isCorrect,
        pointsAwarded
      })),
      score,
      totalPoints,
      percentage,
      passed,
      durationSeconds: req.body.durationSeconds || 0
    });

    await NotificationModel.create({
      recipient: req.user!.id,
      title: `Quiz Result: ${quiz.title}`,
      message: `You scored ${score}/${totalPoints} (${percentage}%) — ${passed ? 'Passed' : 'Try Again'}.`,
      type: 'quiz',
      actionUrl: '/learn/quizzes'
    });

    res.status(201).json({
      success: true,
      attempt,
      breakdown: gradedAnswers
    });
  })
};
