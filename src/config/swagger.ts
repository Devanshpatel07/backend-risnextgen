export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'RIS NextGen LMS Platform API',
    version: '2.0.0',
    description:
      'RESTful API documentation for RIS NextGen Learning Management System covering public catalog, authentication & Admin MFA, Student LMS portal, protected video streaming, assessments, certificates, and Admin platform operations.'
  },
  servers: [
    { url: 'http://localhost:5000/api', description: 'Local Development Server' },
    { url: '/api', description: 'Relative Deployment API' }
  ],
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'ris_access_token' },
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
    }
  },
  tags: [
    { name: 'Auth', description: 'Registration, Login, HTTP-only sessions, Reset Password, Admin MFA' },
    { name: 'Public', description: 'Homepage metrics, Categories, Mentors, Contact & Career submissions' },
    { name: 'Courses', description: 'Catalog, course curriculum details, Admin course CRUD' },
    { name: 'Students', description: 'Student LMS overview & Admin student roster management' },
    { name: 'Enrollments', description: 'Seat reservation, batch assignment, enrollment access control' },
    { name: 'Lessons', description: 'Modules, lessons, progress resume & HMAC-signed protected video playback' },
    { name: 'Assignments', description: 'Assignment creation, submission & grading workflow' },
    { name: 'Quizzes', description: 'Quiz bank, automated scoring & attempts tracking' },
    { name: 'Certificates', description: 'Certificate issuance, lookup & public credential verification' },
    { name: 'LiveSessions', description: 'Online live session scheduling & attendance marking' },
    { name: 'Payments', description: 'Payments history, reservations & Razorpay checkout hooks' },
    { name: 'Communications', description: 'Announcements, in-app notifications & support tickets' },
    { name: 'Admin', description: 'Analytics aggregation pipelines, reports, settings & audit logs' }
  ],
  paths: {
    '/health': { get: { tags: ['Public'], summary: 'Health check', responses: { '200': { description: 'OK' } } } },
    '/auth/register': {
      post: { tags: ['Auth'], summary: 'Register student account', responses: { '201': { description: 'Created' } } }
    },
    '/auth/login': {
      post: { tags: ['Auth'], summary: 'Authenticate user (or return Admin MFA challenge)', responses: { '200': { description: 'Authenticated' } } }
    },
    '/auth/mfa/verify': {
      post: { tags: ['Auth'], summary: 'Verify Admin MFA TOTP or email OTP', responses: { '200': { description: 'Verified' } } }
    },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Clear HTTP-only auth cookies', responses: { '200': { description: 'Logged out' } } } },
    '/auth/forgot-password': { post: { tags: ['Auth'], summary: 'Request password reset email', responses: { '200': { description: 'Sent' } } } },
    '/auth/reset-password': { post: { tags: ['Auth'], summary: 'Reset password via token', responses: { '200': { description: 'Updated' } } } },
    '/auth/me': {
      get: { tags: ['Auth'], security: [{ cookieAuth: [] }, { bearerAuth: [] }], summary: 'Get current user', responses: { '200': { description: 'Profile' } } },
      patch: { tags: ['Auth'], summary: 'Update current user profile', responses: { '200': { description: 'Updated' } } }
    },
    '/courses': {
      get: { tags: ['Courses'], summary: 'List courses with search, category & pagination', responses: { '200': { description: 'Course list' } } },
      post: { tags: ['Courses'], summary: 'Create course (Admin)', responses: { '201': { description: 'Created' } } }
    },
    '/courses/{idOrSlug}': {
      get: { tags: ['Courses'], summary: 'Get course details & curriculum', parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Course detail' } } }
    },
    '/courses/{id}': {
      patch: { tags: ['Courses'], summary: 'Update course (Admin)', responses: { '200': { description: 'Updated' } } },
      delete: { tags: ['Courses'], summary: 'Delete course (Admin)', responses: { '200': { description: 'Deleted' } } }
    },
    '/students/dashboard': { get: { tags: ['Students'], summary: 'Student LMS overview dashboard', responses: { '200': { description: 'Student dashboard data' } } } },
    '/students': { get: { tags: ['Students'], summary: 'List students (Admin)', responses: { '200': { description: 'Students list' } } } },
    '/students/{id}': { patch: { tags: ['Students'], summary: 'Update student (Admin)', responses: { '200': { description: 'Updated' } } } },
    '/students/{id}/suspend': { patch: { tags: ['Students'], summary: 'Suspend or reactivate student (Admin)', responses: { '200': { description: 'Status changed' } } } },
    '/enrollments/reserve': { post: { tags: ['Enrollments'], summary: 'Reserve cohort seat & create enrollment', responses: { '201': { description: 'Enrolled' } } } },
    '/enrollments/me': { get: { tags: ['Enrollments'], summary: 'Get logged-in student enrollments', responses: { '200': { description: 'Enrollments' } } } },
    '/enrollments': { get: { tags: ['Enrollments'], summary: 'List all enrollments & reservations (Admin)', responses: { '200': { description: 'All enrollments' } } } },
    '/lessons/course-workspace/{idOrSlug}': { get: { tags: ['Lessons'], summary: 'Load student learning workspace for course', responses: { '200': { description: 'Workspace payload' } } } },
    '/lessons/{lessonId}/playback-token': { post: { tags: ['Lessons'], summary: 'Authorize video playback & issue short-lived signed token', responses: { '200': { description: 'Signed playback token' } } } },
    '/lessons/stream/{videoAssetId}': { get: { tags: ['Lessons'], summary: 'Stream protected video using signed token', responses: { '206': { description: 'Media stream' } } } },
    '/lessons/{lessonId}/progress': { put: { tags: ['Lessons'], summary: 'Save watch timestamp, learning time, notes & completion', responses: { '200': { description: 'Progress saved' } } } },
    '/assignments': {
      get: { tags: ['Assignments'], summary: 'List assignments', responses: { '200': { description: 'Assignments' } } },
      post: { tags: ['Assignments'], summary: 'Create assignment (Admin)', responses: { '201': { description: 'Created' } } }
    },
    '/assignments/{id}/submit': { post: { tags: ['Assignments'], summary: 'Submit student assignment', responses: { '201': { description: 'Submitted' } } } },
    '/assignments/submissions/{submissionId}/review': { patch: { tags: ['Assignments'], summary: 'Review & grade submission (Admin)', responses: { '200': { description: 'Graded' } } } },
    '/quizzes': {
      get: { tags: ['Quizzes'], summary: 'List quizzes', responses: { '200': { description: 'Quizzes' } } },
      post: { tags: ['Quizzes'], summary: 'Create quiz & questions (Admin)', responses: { '201': { description: 'Created' } } }
    },
    '/quizzes/{id}/attempt': { post: { tags: ['Quizzes'], summary: 'Submit quiz attempt & calculate score', responses: { '201': { description: 'Graded attempt' } } } },
    '/certificates/me': { get: { tags: ['Certificates'], summary: 'Get student certificates', responses: { '200': { description: 'Certificates' } } } },
    '/certificates/verify/{code}': { get: { tags: ['Certificates'], summary: 'Publicly verify certificate credential code', responses: { '200': { description: 'Verified certificate' } } } },
    '/live-sessions': { get: { tags: ['LiveSessions'], summary: 'List live classes', responses: { '200': { description: 'Sessions' } } } },
    '/live-sessions/attendance': { post: { tags: ['LiveSessions'], summary: 'Mark live class attendance (Admin)', responses: { '200': { description: 'Saved' } } } },
    '/payments': { get: { tags: ['Payments'], summary: 'List payments & reservations', responses: { '200': { description: 'Payments' } } } },
    '/communications/announcements': { get: { tags: ['Communications'], summary: 'List announcements', responses: { '200': { description: 'Announcements' } } } },
    '/communications/notifications': { get: { tags: ['Communications'], summary: 'List user notifications', responses: { '200': { description: 'Notifications' } } } },
    '/communications/tickets': { get: { tags: ['Communications'], summary: 'List support tickets', responses: { '200': { description: 'Tickets' } } } },
    '/admin/analytics': { get: { tags: ['Admin'], summary: 'Admin dashboard aggregation metrics & charts', responses: { '200': { description: 'Analytics payload' } } } },
    '/admin/reports': { get: { tags: ['Admin'], summary: 'Course, batch & revenue reports', responses: { '200': { description: 'Reports payload' } } } },
    '/admin/settings': {
      get: { tags: ['Admin'], summary: 'Get website settings', responses: { '200': { description: 'Settings' } } },
      put: { tags: ['Admin'], summary: 'Update website settings', responses: { '200': { description: 'Updated' } } }
    },
    '/admin/audit-logs': { get: { tags: ['Admin'], summary: 'Paginated security audit logs', responses: { '200': { description: 'Audit logs' } } } }
  }
};
