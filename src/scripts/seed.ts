import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'url';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import {
  AnnouncementModel,
  AssignmentModel,
  AttendanceModel,
  AuditLogModel,
  BatchModel,
  CareerApplicationModel,
  CategoryModel,
  CertificateModel,
  CourseModel,
  EnrollmentModel,
  LessonModel,
  LessonProgressModel,
  LiveSessionModel,
  ModuleModel,
  NotificationModel,
  PaymentModel,
  QuestionModel,
  QuizAttemptModel,
  QuizModel,
  SettingModel,
  SubmissionModel,
  SupportTicketModel,
  UserModel,
  VideoAssetModel
} from '../models/index.js';

export async function seedDatabase(options: { quiet?: boolean } = {}) {
  const log = (...args: unknown[]) => {
    if (!options.quiet) console.log(...args);
  };

  log('[SEED] Checking platform settings...');
  const settingsDoc = await SettingModel.findOneAndUpdate(
    { key: 'platform_settings' },
    { $setOnInsert: { key: 'platform_settings' } },
    { upsert: true, new: true }
  );

  // 1. Categories
  const categorySeed = [
    { name: 'Technology', slug: 'technology', icon: 'Cpu', displayOrder: 1 },
    { name: 'Data Science', slug: 'data-science', icon: 'BarChart3', displayOrder: 2 },
    { name: 'Business', slug: 'business', icon: 'Briefcase', displayOrder: 3 },
    { name: 'Finance', slug: 'finance', icon: 'LineChart', displayOrder: 4 },
    { name: 'Design', slug: 'design', icon: 'Palette', displayOrder: 5 }
  ];

  const categoryMap = new Map<string, any>();
  for (const cat of categorySeed) {
    const doc = await CategoryModel.findOneAndUpdate(
      { slug: cat.slug },
      { $setOnInsert: cat },
      { upsert: true, new: true }
    );
    categoryMap.set(cat.name, doc);
  }

  // 2. Mentors
  const mentorSeed = [
    {
      fullName: 'Dr. Aditya Vikram Singhal',
      roleTitle: 'Chief Academic Officer & Cloud Defense Lead',
      pedigree: 'Ex-Google Principal Architect',
      education: 'Ph.D. in Distributed Systems, IIT Delhi',
      bio: 'Over 16 years leading high-scale distributed infrastructure, zero-trust security, and real-time stream processing.',
      avatarUrl:
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
      skills: ['Cloud Security', 'Zero Trust', 'Distributed Systems', 'Kubernetes'],
      linkedinUrl: 'https://www.linkedin.com/company/risnextgen',
      experienceYears: 16,
      displayOrder: 1
    },
    {
      fullName: 'Dr. Ananya Roy',
      roleTitle: 'Head of AI & Machine Learning',
      pedigree: 'Ex-Meta AI Research Fellow',
      education: 'M.S. & Ph.D. in Computer Science, Stanford',
      bio: 'Pioneered production LLM fine-tuning, RAG retrieval systems, and agentic workflow benchmarks.',
      avatarUrl:
        'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80',
      skills: ['Generative AI', 'PyTorch', 'RAG Systems', 'MLOps'],
      linkedinUrl: 'https://www.linkedin.com/company/risnextgen',
      experienceYears: 12,
      displayOrder: 2
    },
    {
      fullName: 'Vikramaditya Rao',
      roleTitle: 'VP of Engineering & Cloud Systems',
      pedigree: 'Ex-AWS Senior Solutions Architect',
      education: 'B.Tech, BITS Pilani',
      bio: 'Scaled multi-region cloud backends and resilient CI/CD architectures for Fortune 100 enterprise systems.',
      avatarUrl:
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=80',
      skills: ['AWS', 'Microservices', 'DevOps & SRE', 'Terraform'],
      linkedinUrl: 'https://www.linkedin.com/company/risnextgen',
      experienceYears: 14,
      displayOrder: 3
    },
    {
      fullName: 'Nidhi Deshmukh',
      roleTitle: 'Director of Product Management Tracks',
      pedigree: 'Ex-Razorpay & Swiggy Director of Product',
      education: 'MBA, IIM Ahmedabad',
      bio: 'Built high-growth fintech and consumer platforms to tens of millions of users and mentored 400+ product managers.',
      avatarUrl:
        'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=400&q=80',
      skills: ['Product Strategy', 'Growth Loops', 'Unit Economics', 'Roadmapping'],
      linkedinUrl: 'https://www.linkedin.com/company/risnextgen',
      experienceYears: 11,
      displayOrder: 4
    },
    {
      fullName: 'Kunal Sengupta',
      roleTitle: 'Principal Data & Career Advisor',
      pedigree: 'Ex-Talent & Data Partner at Microsoft & Flipkart',
      education: 'XLRI Jamshedpur',
      bio: 'Deep expertise in relational & NoSQL data modeling, SQL query optimization, and executive career placement.',
      avatarUrl:
        'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=400&q=80',
      skills: ['PostgreSQL', 'MongoDB', 'Query Tuning', 'Career Coaching'],
      linkedinUrl: 'https://www.linkedin.com/company/risnextgen',
      experienceYears: 13,
      displayOrder: 5
    },
    {
      fullName: 'Tanvi Mathur',
      roleTitle: 'Lead Full Stack & UI/UX Architect',
      pedigree: 'Ex-Uber Senior Frontend Engineer',
      education: 'B.Tech, NIT Trichy',
      bio: 'Architected high-performance React and Next.js platforms and enterprise Figma design systems.',
      avatarUrl:
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
      skills: ['React', 'Next.js', 'React Native', 'Design Systems'],
      linkedinUrl: 'https://www.linkedin.com/company/risnextgen',
      experienceYears: 9,
      displayOrder: 6
    }
  ];

  if (!settingsDoc.publicMentors || settingsDoc.publicMentors.length === 0) {
    settingsDoc.publicMentors = mentorSeed.map((m) => ({
      fullName: m.fullName,
      roleTitle: m.roleTitle,
      pedigree: m.pedigree,
      education: m.education,
      bio: m.bio,
      avatarUrl: m.avatarUrl,
      skills: m.skills,
      experienceYears: m.experienceYears,
      isFeatured: true
    }));
    await settingsDoc.save();
  }

  // 3. Users (Students + Admin + SuperAdmin)
  const demoPasswordHash = await bcrypt.hash('password123', 10);
  const userSeeds = [
    {
      fullName: 'Aman Sharma',
      email: 'student@risnextgen.com',
      phone: '+91 98765 11223',
      passwordHash: demoPasswordHash,
      role: 'Student',
      status: 'active',
      studentCode: 'RIS-2026-1001',
      headline: 'Cloud Security & AI Engineering Fellow',
      bio: 'Building resilient zero-trust cloud systems and RAG microservice applications through RIS NextGen live online cohorts.',
      emailVerified: true,
      avatarUrl:
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'
    },
    {
      fullName: 'Rohit Deshmukh',
      email: 'rohit.deshmukh@risnextgen.com',
      phone: '+91 98765 12345',
      passwordHash: demoPasswordHash,
      role: 'Student',
      status: 'active',
      studentCode: 'RIS-2026-1002',
      headline: 'Cybersecurity Cohort Learner',
      emailVerified: true
    },
    {
      fullName: 'Sneha Nair',
      email: 'sneha.nair@risnextgen.com',
      phone: '+91 98123 45678',
      passwordHash: demoPasswordHash,
      role: 'Student',
      status: 'active',
      studentCode: 'RIS-2026-1003',
      headline: 'AI/ML Master Fellowship Learner',
      emailVerified: true
    },
    {
      fullName: 'Platform Admin',
      email: 'admin@risnextgen.com',
      phone: '+91 98765 43210',
      passwordHash: demoPasswordHash,
      role: 'Admin',
      status: 'active',
      headline: 'RIS NextGen LMS Operations Administrator',
      emailVerified: true,
      mfaEnabled: false,
      avatarUrl:
        'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=200&q=80'
    },
    {
      fullName: 'RIS Super Admin',
      email: 'superadmin@risnextgen.com',
      phone: '+91 98765 43210',
      passwordHash: demoPasswordHash,
      role: 'SuperAdmin',
      status: 'active',
      headline: 'Super Administrator — Full Platform Governance',
      emailVerified: true,
      mfaEnabled: false
    }
  ];

  const userMap = new Map<string, any>();
  for (const u of userSeeds) {
    const doc = await UserModel.findOneAndUpdate(
      { email: u.email },
      { $setOnInsert: u },
      { upsert: true, new: true }
    );
    userMap.set(u.email, doc);
  }

  const defaultBatches = [
    { batchId: 'batch-1', label: 'Batch 1', startDate: '21 November 2026', timing: '6:00 PM IST (Online Live)', seatsLimit: 40, isOpen: true },
    { batchId: 'batch-2', label: 'Batch 2', startDate: '15 December 2026', timing: '6:00 PM IST (Online Live)', seatsLimit: 40, isOpen: true },
    { batchId: 'batch-3', label: 'Batch 3', startDate: '15 January 2027', timing: '6:00 PM IST (Online Live)', seatsLimit: 40, isOpen: true }
  ];

  // 4. All 10 RIS NextGen Courses
  const courseSeeds = [
    {
      slug: 'cybersecurity-ethical-hacking-cloud-defense',
      title: 'Cybersecurity, Ethical Hacking & Cloud Defense Fellowship',
      subtitle: 'Zero-Trust Cloud Security, Penetration Testing & Enterprise SOC Operations',
      description:
        'Master threat modeling, penetration testing, SIEM operations, zero-trust architectures, and incident response simulations with hands-on online lab environments.',
      categoryName: 'Technology',
      mentorIdx: 0,
      duration: '18 Weeks',
      difficultyLevel: 'Intermediate',
      price: 36999,
      oldPrice: 55999,
      badge: 'Flagship Program',
      isFeatured: true,
      sequenceOrder: 1,
      skills: ['Network Security', 'Kali Linux', 'Wireshark', 'Metasploit', 'Cloud Security', 'SIEM'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'artificial-intelligence-machine-learning-fellowship',
      title: 'Artificial Intelligence & Machine Learning (AI/ML) Master Fellowship',
      subtitle: 'Deep Learning, LLM Fine-Tuning, Production RAG & Agentic AI Workflows',
      description:
        'Build autonomous multi-agent pipelines, RAG architectures, neural networks, fine-tune foundation models, and deploy production AI microservices online.',
      categoryName: 'Technology',
      mentorIdx: 1,
      duration: '16 Weeks',
      difficultyLevel: 'Intermediate',
      price: 44999,
      oldPrice: 69999,
      badge: 'Master Fellowship',
      isFeatured: true,
      sequenceOrder: 2,
      skills: ['Python', 'PyTorch', 'LangChain', 'Vector DBs', 'RAG Systems', 'MLOps'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'full-stack-software-engineering-cloud-native',
      title: 'Full Stack Software Engineering & Cloud Native Systems',
      subtitle: 'React, Next.js, Node.js, Microservices, Docker & Kubernetes',
      description:
        'Master modern microservices, React 19, Next.js, Node.js, Docker, Kubernetes, and AWS cloud deployment with production-grade capstone architectures.',
      categoryName: 'Technology',
      mentorIdx: 5,
      duration: '24 Weeks',
      difficultyLevel: 'All Levels',
      price: 38999,
      oldPrice: 59999,
      badge: 'Popular Cohort',
      isFeatured: true,
      sequenceOrder: 3,
      skills: ['React', 'Node.js', 'Docker', 'AWS', 'PostgreSQL', 'Microservices'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'applied-data-science-machine-learning-analytics',
      title: 'Applied Data Science, Machine Learning & Big Data Analytics',
      subtitle: 'Statistical Modeling, Feature Engineering, Spark & Predictive Systems',
      description:
        'From data wrangling to predictive analytics, statistical modeling, and MLOps. Work on real enterprise datasets with live online mentorship.',
      categoryName: 'Data Science',
      mentorIdx: 1,
      duration: '20 Weeks',
      difficultyLevel: 'All Levels',
      price: 34999,
      oldPrice: 54999,
      badge: 'Core Track',
      isFeatured: true,
      sequenceOrder: 4,
      skills: ['Python', 'Pandas', 'Scikit-Learn', 'Apache Spark', 'Tableau', 'MLOps'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'cloud-devops-cicd-site-reliability-engineering',
      title: 'Cloud DevOps, CI/CD Pipelines & Site Reliability Engineering',
      subtitle: 'Kubernetes Clusters, Terraform IaC, GitHub Actions & Observability',
      description:
        'Automate zero-downtime deployments with Terraform, GitHub Actions, Kubernetes, Prometheus, and Grafana infrastructure monitoring.',
      categoryName: 'Technology',
      mentorIdx: 2,
      duration: '16 Weeks',
      difficultyLevel: 'Advanced',
      price: 37999,
      oldPrice: 58999,
      badge: 'Industry Certified',
      isFeatured: false,
      sequenceOrder: 5,
      skills: ['Kubernetes', 'Terraform', 'CI/CD', 'Docker', 'Prometheus', 'AWS EKS'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1618401471353-b98afee0b2eb?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'database-engineering-sql-nosql-data-architecture',
      title: 'Database Engineering & Modern Data Architecture (SQL & NoSQL)',
      subtitle: 'PostgreSQL, Oracle Database, MongoDB Sharding & Indexing Internals',
      description:
        'Master structured database engines (PostgreSQL, Oracle, SQL) and unstructured NoSQL systems (MongoDB) with query optimization and replication.',
      categoryName: 'Technology',
      mentorIdx: 4,
      duration: '14 Weeks',
      difficultyLevel: 'Beginner',
      price: 32999,
      oldPrice: 48999,
      badge: 'Hands-on Lab',
      isFeatured: false,
      sequenceOrder: 6,
      skills: ['PostgreSQL', 'Oracle Database', 'SQL', 'MongoDB', 'Indexing', 'Query Tuning'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1544383835-bda2bc66a55d?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'strategic-product-management-tech-leadership',
      title: 'Strategic Product Management & Tech Leadership',
      subtitle: 'PRDs, Experimentation, Growth Loops & Enterprise Product Scaling',
      description:
        'Drive product lifecycle from ideation to scale. Learn user research, PRD authoring, unit economics, data-driven prioritization, and roadmapping.',
      categoryName: 'Business',
      mentorIdx: 3,
      duration: '14 Weeks',
      difficultyLevel: 'Beginner',
      price: 29999,
      oldPrice: 47999,
      badge: 'Executive Track',
      isFeatured: false,
      sequenceOrder: 7,
      skills: ['Product Strategy', 'Wireframing', 'A/B Testing', 'Agile', 'Metrics & KPIs'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1531403009284-440f080d1e12?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'mobile-app-development-react-native-expo',
      title: 'Mobile App Development with React Native & Expo',
      subtitle: 'Cross-Platform iOS & Android Engineering with Offline Sync',
      description:
        'Build cross-platform iOS and Android apps with native device APIs, state management, offline support, and automated store release pipelines.',
      categoryName: 'Technology',
      mentorIdx: 5,
      duration: '14 Weeks',
      difficultyLevel: 'Intermediate',
      price: 29999,
      oldPrice: 45999,
      badge: 'Project Driven',
      isFeatured: false,
      sequenceOrder: 8,
      skills: ['React Native', 'Expo', 'TypeScript', 'Native Modules', 'App Store CI/CD'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'enterprise-ui-ux-design-systems-engineering',
      title: 'Enterprise UI/UX Design & Design Systems Engineering',
      subtitle: 'Figma Design Tokens, Accessibility & Interactive Prototyping',
      description:
        'Create scalable design systems in Figma, conduct cognitive walkthroughs, test user behaviors, and hand off production design specifications.',
      categoryName: 'Design',
      mentorIdx: 5,
      duration: '12 Weeks',
      difficultyLevel: 'Beginner',
      price: 24999,
      oldPrice: 39999,
      badge: 'Portfolio Ready',
      isFeatured: false,
      sequenceOrder: 9,
      skills: ['Figma', 'Design Tokens', 'User Research', 'Prototyping', 'Micro-interactions'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?auto=format&fit=crop&w=800&q=80'
    },
    {
      slug: 'corporate-financial-modeling-fintech-valuation',
      title: 'Corporate Financial Modeling, M&A & Fintech Valuation',
      subtitle: 'DCF Modeling, Venture Deals & Quantitative Financial Analysis',
      description:
        'Hands-on financial statement analysis, DCF valuation, venture capital deal structuring, and algorithmic financial foundations.',
      categoryName: 'Finance',
      mentorIdx: 3,
      duration: '16 Weeks',
      difficultyLevel: 'Intermediate',
      price: 31999,
      oldPrice: 49999,
      badge: 'Finance Core',
      isFeatured: false,
      sequenceOrder: 10,
      skills: ['Financial Modeling', 'Valuation', 'LBO', 'Equity Research', 'Fintech APIs'],
      thumbnailUrl:
        'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=800&q=80'
    }
  ];

  const courseDocs: any[] = [];
  for (const c of courseSeeds) {
    const cat = categoryMap.get(c.categoryName) || categoryMap.get('Technology');
    const mentor = mentorSeed[c.mentorIdx] || mentorSeed[0];
    const doc = await CourseModel.findOneAndUpdate(
      { slug: c.slug },
      {
        $setOnInsert: {
          slug: c.slug,
          title: c.title,
          subtitle: c.subtitle,
          description: c.description,
          category: cat._id,
          categoryName: cat.name,
          mentorName: mentor.fullName,
          mentorRole: mentor.roleTitle,
          mentorPedigree: mentor.pedigree,
          mentorAvatar: mentor.avatarUrl,
          thumbnailUrl: c.thumbnailUrl,
          duration: c.duration,
          difficultyLevel: c.difficultyLevel,
          mode: '100% Online Live (6:00 PM IST)',
          liveTiming: 'Live Sessions at 6:00 PM IST',
          scheduleType: 'Weekday Evening & Weekend Labs',
          price: c.price,
          oldPrice: c.oldPrice,
          badge: c.badge,
          skills: c.skills,
          highlights: [
            '100% Live Interactive Online Cohorts (6:00 PM IST)',
            'HD Recorded Sessions & Architectural Notes on LMS',
            '1-on-1 Code Reviews with Senior Practitioners',
            'Production Capstone Projects & Verifiable Credential'
          ],
          outcomes: [
            'Design and deploy real enterprise-grade architectures',
            'Master technical interviews with mock engineering drills',
            'Graduate with verified digital certification & hiring referrals'
          ],
          isFeatured: c.isFeatured,
          isPublished: true,
          registrationOpen: true,
          registrationStatus: 'Registration Open',
          sequenceOrder: c.sequenceOrder,
          batches: defaultBatches
        }
      },
      { upsert: true, new: true }
    );
    courseDocs.push(doc);
    for (const b of defaultBatches) {
      await BatchModel.findOneAndUpdate(
        { course: doc._id, batchId: b.batchId },
        {
          $setOnInsert: {
            course: doc._id,
            batchId: b.batchId,
            label: b.label,
            startDate: b.startDate,
            timing: b.timing,
            mode: 'Online',
            seatsLimit: b.seatsLimit,
            enrolledCount: 0,
            isOpen: b.isOpen
          }
        },
        { upsert: true, new: true }
      );
    }
  }

  // 5. Modules, VideoAssets & Lessons for seeded courses
  const sampleVideoSource = 'https://www.w3schools.com/html/mov_bbb.mp4';
  const adminUser = userMap.get('admin@risnextgen.com');
  const studentUser = userMap.get('student@risnextgen.com');

  const firstThreeCourses = courseDocs.slice(0, 3);
  const courseModuleMap = new Map<string, any[]>();
  const courseLessonMap = new Map<string, any[]>();

  for (const crs of courseDocs) {
    const existingMods = await ModuleModel.find({ course: crs._id }).sort({ order: 1 });
    if (existingMods.length === 0) {
      const modDefinitions = [
        {
          title: 'Module 1: Core Foundations & System Blueprints',
          description: 'Mental models, architecture trade-offs, and local/cloud sandbox setup.',
          order: 1
        },
        {
          title: 'Module 2: Production Implementation & Tooling',
          description: 'Hands-on labs, debugging workflows, and real-world case exercises.',
          order: 2
        },
        {
          title: 'Module 3: Scalability, Security & Observability',
          description: 'Load optimization, threat hardening, and live deployment checks.',
          order: 3
        },
        {
          title: 'Module 4: Enterprise Capstone Defense',
          description: 'End-to-end capstone build reviewed with verified industry mentors.',
          order: 4
        }
      ];

      const mods = await ModuleModel.insertMany(
        modDefinitions.map((m) => ({ ...m, course: crs._id, isPublished: true }))
      );
      courseModuleMap.set(String(crs._id), mods);

      const createdLessons: any[] = [];
      let globalLessonIdx = 1;
      for (const mod of mods.slice(0, firstThreeCourses.some((fc) => String(fc._id) === String(crs._id)) ? 4 : 2)) {
        for (let i = 1; i <= 2; i++) {
          const isYoutubeSample =
            crs.slug === 'cybersecurity-ethical-hacking-cloud-defense' && globalLessonIdx === 1;
          const asset = await VideoAssetModel.create({
            title: isYoutubeSample
              ? `Zero-Trust & Cybersecurity Fundamentals (YouTube)`
              : `${crs.skills[0] || crs.categoryName} Recording #${globalLessonIdx}`,
            course: crs._id,
            module: mod._id,
            sourceType: isYoutubeSample ? 'youtube' : 'external',
            provider: isYoutubeSample ? 'youtube' : 'local_stream',
            youtubeVideoId: isYoutubeSample ? 'inWWhr5tnEA' : undefined,
            privateSourceUrl: isYoutubeSample
              ? 'https://www.youtube-nocookie.com/embed/inWWhr5tnEA'
              : sampleVideoSource,
            thumbnailUrl: crs.thumbnailUrl,
            durationSeconds: isYoutubeSample ? 430 : 1800 + i * 420,
            durationLabel: isYoutubeSample ? '7 mins' : `${30 + i * 7} mins`,
            speakerName: crs.mentorName,
            recordedDateLabel: 'Nov 2026 Cohort Recording',
            watermarkEnabled: true,
            uploadedBy: adminUser._id,
            isActive: true
          });

          const lesson = await LessonModel.create({
            course: crs._id,
            module: mod._id,
            title: `Session 0${globalLessonIdx}: ${mod.title.replace(/^Module \d+:\s*/, '')} — Part ${i}`,
            description: `Interactive online walkthrough covering ${crs.skills.slice(0, 3).join(', ')} with step-by-step live engineering demonstrations.`,
            order: i,
            durationSeconds: asset.durationSeconds,
            durationLabel: asset.durationLabel,
            lessonType: 'recorded',
            videoAsset: asset._id,
            speakerName: crs.mentorName,
            recordedDateLabel: 'Nov 2026 Live Cohort',
            notesContent: `Key takeaways:\n1. Understand architectural constraints before selecting implementation tools.\n2. Follow clean validation, zero-trust checks, and reproducible environment configuration.\n3. Complete the attached lab worksheet prior to the next 6:00 PM IST live session.`,
            resources: [
              {
                title: `${crs.slug}-session-${globalLessonIdx}-slides.pdf`,
                fileUrl: `/resources/${crs.slug}-session-${globalLessonIdx}.pdf`,
                fileType: 'pdf',
                fileSizeLabel: '1.8 MB'
              }
            ],
            isFreePreview: globalLessonIdx === 1,
            isPublished: true
          });
          await VideoAssetModel.findByIdAndUpdate(asset._id, { lesson: lesson._id });
          createdLessons.push(lesson);
          globalLessonIdx++;
        }
      }

      courseLessonMap.set(String(crs._id), createdLessons);
      await CourseModel.findByIdAndUpdate(crs._id, {
        totalModulesCount: mods.length,
        totalLessonsCount: createdLessons.length
      });
    } else {
      courseModuleMap.set(String(crs._id), existingMods);
      const existingLessons = await LessonModel.find({ course: crs._id }).sort({ order: 1 });
      courseLessonMap.set(String(crs._id), existingLessons);
    }
  }

  // 6. Seed Enrollments, Progress, Payments & Certificates for Demo Students
  const cyberCourse = courseDocs[0];
  const aimlCourse = courseDocs[1];
  const fsdCourse = courseDocs[2];

  const existingEnrollCount = await EnrollmentModel.countDocuments();
  if (existingEnrollCount === 0) {
    const p1 = await PaymentModel.create({
      receiptCode: 'PAY-2026-0001',
      student: studentUser._id,
      studentName: studentUser.fullName,
      studentEmail: studentUser.email,
      studentPhone: studentUser.phone || '+91 98765 11223',
      course: cyberCourse._id,
      courseTitle: cyberCourse.title,
      batchId: 'batch-1',
      batchLabel: 'Batch 1',
      batchDate: '21 November 2026',
      amount: cyberCourse.price,
      paymentMode: 'emi',
      provider: 'razorpay',
      gatewayName: 'razorpay',
      paidAt: new Date(),
      status: 'paid'
    });

    const p2 = await PaymentModel.create({
      receiptCode: 'PAY-2026-0002',
      student: studentUser._id,
      studentName: studentUser.fullName,
      studentEmail: studentUser.email,
      studentPhone: studentUser.phone || '+91 98765 11223',
      course: aimlCourse._id,
      courseTitle: aimlCourse.title,
      batchId: 'batch-2',
      batchLabel: 'Batch 2',
      batchDate: '15 December 2026',
      amount: aimlCourse.price,
      paymentMode: 'full',
      provider: 'razorpay',
      gatewayName: 'razorpay',
      paidAt: new Date(),
      status: 'paid'
    });

    const p3 = await PaymentModel.create({
      receiptCode: 'PAY-2026-0003',
      student: userMap.get('rohit.deshmukh@risnextgen.com')._id,
      studentName: 'Rohit Deshmukh',
      studentEmail: 'rohit.deshmukh@risnextgen.com',
      studentPhone: '+91 98765 12345',
      course: cyberCourse._id,
      courseTitle: cyberCourse.title,
      batchId: 'batch-1',
      batchLabel: 'Batch 1',
      batchDate: '21 November 2026',
      amount: cyberCourse.price,
      paymentMode: 'emi',
      provider: 'razorpay',
      gatewayName: 'razorpay',
      paidAt: new Date(),
      status: 'paid'
    });

    const p4 = await PaymentModel.create({
      receiptCode: 'PAY-2026-0004',
      student: userMap.get('sneha.nair@risnextgen.com')._id,
      studentName: 'Sneha Nair',
      studentEmail: 'sneha.nair@risnextgen.com',
      studentPhone: '+91 98123 45678',
      course: aimlCourse._id,
      courseTitle: aimlCourse.title,
      batchId: 'batch-2',
      batchLabel: 'Batch 2',
      batchDate: '15 December 2026',
      amount: aimlCourse.price,
      paymentMode: 'full',
      provider: 'razorpay',
      gatewayName: 'razorpay',
      paidAt: new Date(),
      status: 'paid'
    });

    await BatchModel.findOneAndUpdate(
      { course: cyberCourse._id, batchId: 'batch-1' },
      { $set: { enrolledCount: 2 } }
    );
    await BatchModel.findOneAndUpdate(
      { course: aimlCourse._id, batchId: 'batch-2' },
      { $set: { enrolledCount: 2 } }
    );

    const cyberLessons = courseLessonMap.get(String(cyberCourse._id)) || [];
    const aimlLessons = courseLessonMap.get(String(aimlCourse._id)) || [];

    const e1 = await EnrollmentModel.create({
      student: studentUser._id,
      course: cyberCourse._id,
      reservationId: 'RSV-2026-101',
      batchId: 'batch-1',
      batchLabel: 'Batch 1',
      batchDate: '21 November 2026',
      paymentOption: 'emi',
      payment: p1._id,
      status: 'active',
      progressPercent: 25,
      completedLessonsCount: 2,
      totalLearningSeconds: 5400,
      lastAccessedLesson: cyberLessons[1]?._id || cyberLessons[0]?._id
    });

    await EnrollmentModel.create({
      student: studentUser._id,
      course: aimlCourse._id,
      reservationId: 'RSV-2026-102',
      batchId: 'batch-2',
      batchLabel: 'Batch 2',
      batchDate: '15 December 2026',
      paymentOption: 'full',
      payment: p2._id,
      status: 'active',
      progressPercent: 13,
      completedLessonsCount: 1,
      totalLearningSeconds: 2800,
      lastAccessedLesson: aimlLessons[0]?._id
    });

    await EnrollmentModel.create({
      student: userMap.get('rohit.deshmukh@risnextgen.com')._id,
      course: cyberCourse._id,
      reservationId: 'RSV-2026-103',
      batchId: 'batch-1',
      batchLabel: 'Batch 1',
      batchDate: '21 November 2026',
      paymentOption: 'emi',
      payment: p3._id,
      status: 'active',
      progressPercent: 50,
      completedLessonsCount: 4,
      totalLearningSeconds: 9800
    });

    await EnrollmentModel.create({
      student: userMap.get('sneha.nair@risnextgen.com')._id,
      course: aimlCourse._id,
      reservationId: 'RSV-2026-104',
      batchId: 'batch-2',
      batchLabel: 'Batch 2',
      batchDate: '15 December 2026',
      paymentOption: 'full',
      payment: p4._id,
      status: 'completed',
      progressPercent: 100,
      completedLessonsCount: aimlLessons.length,
      totalLearningSeconds: 18400,
      completedAt: new Date()
    });

    // Completed course for studentUser to showcase verifiable Certificate in Student LMS
    const fsdLessons = courseLessonMap.get(String(fsdCourse._id)) || [];
    const eCompleted = await EnrollmentModel.create({
      student: studentUser._id,
      course: fsdCourse._id,
      reservationId: 'RSV-2026-105',
      batchId: 'batch-1',
      batchLabel: 'Batch 1',
      batchDate: '21 November 2026',
      paymentOption: 'full',
      status: 'completed',
      progressPercent: 100,
      completedLessonsCount: fsdLessons.length,
      totalLearningSeconds: 14200,
      lastAccessedLesson: fsdLessons[0]?._id,
      completedAt: new Date()
    });

    await CertificateModel.create({
      certificateCode: 'RIS-CERT-2026-FS1001',
      student: studentUser._id,
      course: fsdCourse._id,
      enrollment: eCompleted._id,
      recipientName: studentUser.fullName,
      courseTitle: fsdCourse.title,
      completionPercent: 100,
      issuedAt: new Date(),
      status: 'issued',
      issuedBy: adminUser._id
    });

    if (cyberLessons.length >= 2) {
      await LessonProgressModel.insertMany([
        {
          student: studentUser._id,
          course: cyberCourse._id,
          lesson: cyberLessons[0]._id,
          enrollment: e1._id,
          watchedSeconds: 2700,
          lastPositionSeconds: 2650,
          durationSeconds: cyberLessons[0].durationSeconds,
          isCompleted: true,
          completedAt: new Date(),
          personalNotes: 'Reviewed STRIDE threat categories and zero-trust perimeter rules.'
        },
        {
          student: studentUser._id,
          course: cyberCourse._id,
          lesson: cyberLessons[1]._id,
          enrollment: e1._id,
          watchedSeconds: 2700,
          lastPositionSeconds: 980,
          durationSeconds: cyberLessons[1].durationSeconds,
          isCompleted: true,
          completedAt: new Date(),
          personalNotes: 'Wireshark filters: tcp.flags.syn==1 && tcp.flags.ack==0'
        }
      ]);
    }
  }

  // 7. Live Sessions & Attendance
  if ((await LiveSessionModel.countDocuments()) === 0) {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    tomorrow.setHours(18, 0, 0, 0);
    const inThreeDays = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    inThreeDays.setHours(18, 0, 0, 0);
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

    const ls1 = await LiveSessionModel.create({
      title: 'Zero-Trust Cloud Security & IAM Architecture Live Lab',
      description: 'Live hands-on workshop configuring AWS IAM policies, SIEM alerts, and threat rules.',
      course: cyberCourse._id,
      batchId: 'batch-1',
      batchLabel: 'Batch 1',
      mentorName: 'Dr. Aditya Vikram Singhal',
      scheduledAt: tomorrow,
      durationMinutes: 90,
      timingLabel: '6:00 PM IST',
      platform: 'Zoom',
      meetingUrl: 'https://zoom.us/j/9988776655',
      meetingPasscode: 'RIS2026',
      status: 'scheduled',
      createdBy: adminUser._id
    });

    await LiveSessionModel.create({
      title: 'Production RAG Systems with Hybrid Search & Reranking',
      description: 'Implementing vector retrieval with metadata filters and LLM evaluation checks.',
      course: aimlCourse._id,
      batchId: 'batch-2',
      batchLabel: 'Batch 2',
      mentorName: 'Dr. Ananya Roy',
      scheduledAt: inThreeDays,
      durationMinutes: 90,
      timingLabel: '6:00 PM IST',
      platform: 'Google Meet',
      meetingUrl: 'https://meet.google.com/ris-next-gen',
      status: 'scheduled',
      createdBy: adminUser._id
    });

    const pastSession = await LiveSessionModel.create({
      title: 'Orientation & Enterprise Threat Modeling Kickoff',
      course: cyberCourse._id,
      batchId: 'batch-1',
      batchLabel: 'Batch 1',
      mentorName: 'Dr. Aditya Vikram Singhal',
      scheduledAt: twoDaysAgo,
      durationMinutes: 90,
      timingLabel: '6:00 PM IST',
      platform: 'Zoom',
      meetingUrl: 'https://zoom.us/j/9988776600',
      status: 'completed',
      createdBy: adminUser._id
    });

    await AttendanceModel.create({
      liveSession: pastSession._id,
      course: cyberCourse._id,
      student: studentUser._id,
      status: 'present',
      joinedAt: twoDaysAgo,
      markedBy: adminUser._id
    });
    void ls1;
  }

  // 8. Assignments & Submissions
  if ((await AssignmentModel.countDocuments()) === 0) {
    const a1 = await AssignmentModel.create({
      course: cyberCourse._id,
      title: 'Enterprise Threat Model & SIEM Rule Pack',
      description:
        'Create a STRIDE threat model for a multi-tenant SaaS API and provide 5 Sigma/SIEM detection rules.',
      instructions:
        'Submit a public/private GitHub repository link or structured markdown report explaining attack vectors and mitigations.',
      maxScore: 100,
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      isPublished: true,
      createdBy: adminUser._id
    });

    await AssignmentModel.create({
      course: aimlCourse._id,
      title: 'Build a Hybrid RAG Question-Answering Pipeline',
      description:
        'Implement document chunking, dense embeddings, and citation verification on a technical knowledge base.',
      instructions: 'Include evaluation latency & groundedness metrics in your repository README.',
      maxScore: 100,
      dueDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      isPublished: true,
      createdBy: adminUser._id
    });

    const rohit = userMap.get('rohit.deshmukh@risnextgen.com');
    await SubmissionModel.create({
      assignment: a1._id,
      course: cyberCourse._id,
      student: rohit._id,
      submissionText: 'Completed STRIDE matrix covering auth spoofing, token tampering, and S3 bucket exposure.',
      repoOrLinkUrl: 'https://github.com/risnextgen-labs/rohit-threat-model',
      status: 'submitted',
      submittedAt: new Date()
    });
  }

  // 9. Quizzes & Questions
  if ((await QuizModel.countDocuments()) === 0) {
    const q1 = await QuizModel.create({
      course: cyberCourse._id,
      title: 'Cloud Defense & Network Forensics Assessment 01',
      description: 'Covers zero-trust network segmentation, Wireshark filters, and OWASP API security.',
      timeLimitMinutes: 15,
      passingPercentage: 60,
      maxAttempts: 5,
      questionsCount: 3,
      isPublished: true,
      createdBy: adminUser._id
    });

    const createdQs = await QuestionModel.insertMany([
      {
        quiz: q1._id,
        prompt: 'Which Wireshark display filter isolates initial TCP SYN packets without ACK flags?',
        options: [
          { id: 'a', text: 'tcp.flags.syn == 1 && tcp.flags.ack == 0' },
          { id: 'b', text: 'tcp.port == 443 && udp' },
          { id: 'c', text: 'http.request.method == POST' },
          { id: 'd', text: 'ip.ttl > 128' }
        ],
        correctOptionId: 'a',
        explanation: 'A TCP SYN flood or scan sends SYN=1 while ACK remains 0 before handshake completion.',
        points: 1,
        order: 1
      },
      {
        quiz: q1._id,
        prompt: 'What is the core principle of Zero-Trust Architecture?',
        options: [
          { id: 'a', text: 'Trust all traffic originating inside the corporate VPN' },
          { id: 'b', text: 'Never trust implicitly; verify every identity, device, and request continuously' },
          { id: 'c', text: 'Disable TLS inside private VPC subnets' },
          { id: 'd', text: 'Rely solely on perimeter firewalls' }
        ],
        correctOptionId: 'b',
        explanation: 'Zero-Trust assumes breach and enforces continuous least-privilege verification.',
        points: 1,
        order: 2
      },
      {
        quiz: q1._id,
        prompt: 'Which HTTP cookie flags protect session JWTs from client-side XSS script theft?',
        options: [
          { id: 'a', text: 'Domain=*' },
          { id: 'b', text: 'HttpOnly and Secure' },
          { id: 'c', text: 'Max-Age=0 only' },
          { id: 'd', text: 'Plaintext Path' }
        ],
        correctOptionId: 'b',
        explanation: 'HttpOnly prevents JavaScript document.cookie access; Secure enforces HTTPS transport.',
        points: 1,
        order: 3
      }
    ]);

    await QuizAttemptModel.create({
      quiz: q1._id,
      course: cyberCourse._id,
      student: userMap.get('rohit.deshmukh@risnextgen.com')._id,
      answers: createdQs.map((q) => ({
        question: q._id,
        selectedOptionId: q.correctOptionId,
        isCorrect: true,
        pointsAwarded: 1
      })),
      score: 3,
      totalPoints: 3,
      percentage: 100,
      passed: true,
      durationSeconds: 185
    });

    const q2 = await QuizModel.create({
      course: aimlCourse._id,
      title: 'Transformers, Embeddings & RAG Systems Checkpoint',
      description: 'Verify core understanding of attention scaling, vector similarity, and grounding.',
      timeLimitMinutes: 15,
      passingPercentage: 60,
      maxAttempts: 5,
      questionsCount: 2,
      isPublished: true,
      createdBy: adminUser._id
    });

    await QuestionModel.insertMany([
      {
        quiz: q2._id,
        prompt: 'Why is scaled dot-product attention divided by sqrt(d_k)?',
        options: [
          { id: 'a', text: 'To reduce softmax saturation caused by large dot-product magnitudes' },
          { id: 'b', text: 'To convert embeddings into integer tokens' },
          { id: 'c', text: 'To remove positional encoding weights' },
          { id: 'd', text: 'To double sequence length capacity' }
        ],
        correctOptionId: 'a',
        explanation: 'Scaling keeps variance stable so softmax gradients do not vanish.',
        points: 1,
        order: 1
      },
      {
        quiz: q2._id,
        prompt: 'Which retrieval strategy combines lexical keyword matching with dense semantic search?',
        options: [
          { id: 'a', text: 'Zero-shot prompting' },
          { id: 'b', text: 'Hybrid Search (BM25 + Vector Similarity)' },
          { id: 'c', text: 'Gradient clipping' },
          { id: 'd', text: 'Greedy decoding' }
        ],
        correctOptionId: 'b',
        explanation: 'Combining sparse BM25 with dense vector retrieval handles both exact acronyms and semantic intent.',
        points: 1,
        order: 2
      }
    ]);
  }

  // 10. Announcements, Notifications, Support Tickets & Career Applications
  if ((await AnnouncementModel.countDocuments()) === 0) {
    await AnnouncementModel.create([
      {
        title: 'Online Masterclasses Live at 6:00 PM IST',
        content:
          'All upcoming RIS NextGen cohorts operate 100% online with live sessions at 6:00 PM IST and HD recordings uploaded inside your Student LMS within 2 hours.',
        audience: 'all',
        priority: 'important',
        isPinned: true,
        isPublished: true,
        createdBy: adminUser._id
      },
      {
        title: 'Batch 1, Batch 2 & Batch 3 Admissions Schedule',
        content:
          'Verified cohort launch dates: Batch 1 (21 November 2026), Batch 2 (15 December 2026), and Batch 3 (15 January 2027). Reach out to Admissions via Help & Support for batch switching.',
        audience: 'all',
        priority: 'info',
        isPinned: false,
        isPublished: true,
        createdBy: adminUser._id
      }
    ]);
  }

  if ((await NotificationModel.countDocuments()) === 0) {
    await NotificationModel.create([
      {
        recipient: studentUser._id,
        title: 'Upcoming Live Lab Tomorrow at 6:00 PM IST',
        message: 'Join Dr. Aditya Vikram Singhal for Zero-Trust Cloud Security & IAM Architecture.',
        type: 'live_class',
        actionUrl: '/learn/live-classes',
        isRead: false
      },
      {
        recipient: studentUser._id,
        title: 'Certificate Ready: Full Stack Software Engineering',
        message: 'Your verifiable digital certificate (RIS-CERT-2026-FS1001) has been issued.',
        type: 'certificate',
        actionUrl: '/learn/certificates',
        isRead: false
      }
    ]);
  }

  if ((await SupportTicketModel.countDocuments()) === 0) {
    await SupportTicketModel.create({
      ticketCode: 'TKT-2026-001',
      user: studentUser._id,
      requesterName: studentUser.fullName,
      requesterEmail: studentUser.email,
      requesterPhone: studentUser.phone,
      subject: 'SIEM Lab Sandbox Environment Access',
      category: 'course',
      course: cyberCourse._id,
      priority: 'medium',
      status: 'in_progress',
      messages: [
        {
          senderRole: 'Student',
          senderName: studentUser.fullName,
          body: 'Could you share the step-by-step Wireshark sample PCAP lab instructions?'
        },
        {
          senderRole: 'Admin',
          senderName: adminUser.fullName,
          body: 'Attached the updated PCAP lab guide in Module 1 Session 02 resources inside your LMS course player.'
        }
      ]
    });
  }

  if ((await CareerApplicationModel.countDocuments()) === 0) {
    await CareerApplicationModel.insertMany([
      {
        applicationCode: 'APP-2026-001',
        opportunity: 'Technical Mentor',
        fullName: 'Siddharth Verma',
        email: 'siddharth.v@example.com',
        phone: '+91 98765 43210',
        expertise: 'Cybersecurity & Cloud Defense',
        experience: '6 Years',
        linkedin: 'https://linkedin.com/in/siddharth-verma',
        resumeName: 'Siddharth_Verma_Resume.pdf',
        introduction:
          'Lead Cloud Security Architect specializing in SIEM, zero-trust architectures, and mentoring engineers remotely.',
        status: 'Under Review'
      },
      {
        applicationCode: 'APP-2026-002',
        opportunity: 'Tutor',
        fullName: 'Pooja Raghavan',
        email: 'pooja.raghavan@example.com',
        phone: '+91 98111 22334',
        expertise: 'Artificial Intelligence & Machine Learning',
        experience: '5 Years',
        linkedin: 'https://linkedin.com/in/pooja-raghavan',
        resumeName: 'Pooja_Raghavan_CV.pdf',
        introduction:
          'Staff ML Engineer specializing in PyTorch and autonomous multi-agent pipelines with online live teaching experience.',
        status: 'Interview Scheduled'
      }
    ]);
  }

  if ((await AuditLogModel.countDocuments()) === 0) {
    await AuditLogModel.create({
      actor: adminUser._id,
      actorEmail: adminUser.email,
      actorRole: adminUser.role,
      action: 'SYSTEM_SEED_COMPLETE',
      resourceType: 'Setting',
      details: { message: 'Initial RIS NextGen LMS collections seeded cleanly' },
      status: 'success'
    });
  }

  log('[SEED] Completed MongoDB database seed.');
}

// Run standalone CLI execution if invoked directly
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  connectDatabase(env.mongodbUri)
    .then(() => seedDatabase())
    .then(() => disconnectDatabase())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[SEED ERROR]', err);
      process.exit(1);
    });
}
