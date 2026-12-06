import mongoose, { Document, Schema } from 'mongoose';

export interface IPublicMentorProfile {
  fullName: string;
  roleTitle: string;
  pedigree: string;
  education?: string;
  bio: string;
  avatarUrl?: string;
  skills: string[];
  experienceYears?: number;
  isFeatured?: boolean;
}

export interface ISetting extends Document {
  key: string;
  siteName: string;
  tagline: string;
  location: string;
  workModel: string;
  trainingMode: string;
  liveSessionTime: string;
  supportEmail: string;
  supportPhone: string;
  secondaryPhone: string;
  whatsappNumber: string;
  socialLinks: {
    linkedin: string;
    instagram: string;
    facebook: string;
  };
  features: {
    enableRazorpayPayments: boolean;
    enableSelfRegistration: boolean;
    enableAdminMfa: boolean;
    maintenanceMode: boolean;
  };
  verifiedStats: {
    industryExperts: number;
    learnersCount: number;
    hiringPartnersCount: number;
    programsCount: number;
  };
  hiringPartners: Array<{
    name: string;
    tier: string;
    industry: string;
  }>;
  publicMentors: IPublicMentorProfile[];
  updatedAt: Date;
  createdAt: Date;
}

const publicMentorSchema = new Schema<IPublicMentorProfile>(
  {
    fullName: { type: String, required: true, trim: true },
    roleTitle: { type: String, required: true, trim: true },
    pedigree: { type: String, required: true, trim: true },
    education: { type: String, trim: true },
    bio: { type: String, required: true, trim: true },
    avatarUrl: { type: String, trim: true },
    skills: { type: [String], default: [] },
    experienceYears: { type: Number, default: 10 },
    isFeatured: { type: Boolean, default: true }
  },
  { _id: false }
);

const settingSchema = new Schema<ISetting>(
  {
    key: { type: String, default: 'platform_settings', unique: true },
    siteName: { type: String, default: 'RIS NextGen', trim: true },
    tagline: {
      type: String,
      default: 'Upgrade Your Skills. Build Your Next-Gen Career.',
      trim: true
    },
    location: { type: String, default: 'Remote / Online', trim: true },
    workModel: { type: String, default: '100% Remote', trim: true },
    trainingMode: { type: String, default: 'Online', trim: true },
    liveSessionTime: { type: String, default: '6:00 PM IST', trim: true },
    supportEmail: { type: String, default: 'risnextgenpvtltd@gmail.com', trim: true },
    supportPhone: { type: String, default: '+91 98765 43210', trim: true },
    secondaryPhone: { type: String, default: '+91 (80) 4120 9000', trim: true },
    whatsappNumber: { type: String, default: '919876543210', trim: true },
    socialLinks: {
      linkedin: { type: String, default: 'https://www.linkedin.com/company/risnextgen' },
      instagram: { type: String, default: 'https://www.instagram.com/risnextgen/' },
      facebook: { type: String, default: 'https://www.facebook.com/risnextgen' }
    },
    features: {
      enableRazorpayPayments: { type: Boolean, default: true },
      enableSelfRegistration: { type: Boolean, default: true },
      enableAdminMfa: { type: Boolean, default: true },
      maintenanceMode: { type: Boolean, default: false }
    },
    verifiedStats: {
      industryExperts: { type: Number, default: 15 },
      learnersCount: { type: Number, default: 500 },
      hiringPartnersCount: { type: Number, default: 3 },
      programsCount: { type: Number, default: 10 }
    },
    hiringPartners: {
      type: [
        {
          name: { type: String, required: true },
          tier: { type: String, required: true },
          industry: { type: String, required: true }
        }
      ],
      default: [
        {
          name: 'Eldeco System Indicator',
          tier: 'Verified Partner',
          industry: 'Systems Integration & Infrastructure'
        },
        {
          name: 'Technowise Solution Limited',
          tier: 'Verified Partner',
          industry: 'Enterprise IT Solutions'
        },
        {
          name: 'RISIIT Sys LLC',
          tier: 'Verified Partner',
          industry: 'Cloud & Cyber Architecture'
        }
      ]
    },
    publicMentors: {
      type: [publicMentorSchema],
      default: [
        {
          fullName: 'Dr. Aditya Vikram Singhal',
          roleTitle: 'Chief Academic Officer & Cloud Defense Lead',
          pedigree: 'Ex-Google Principal Architect',
          education: 'Ph.D. in Distributed Systems, IIT Delhi',
          bio: 'Over 16 years leading high-scale distributed infrastructure, zero-trust security, and real-time stream processing.',
          avatarUrl:
            'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=400&q=80',
          skills: ['Zero-Trust Security', 'Kubernetes', 'SOC Operations', 'Cloud Architecture'],
          experienceYears: 16,
          isFeatured: true
        },
        {
          fullName: 'Ananya Deshmukh',
          roleTitle: 'Director of Applied AI & Data Engineering',
          pedigree: 'Ex-Microsoft Applied AI Lead',
          education: 'M.Tech in AI, IISc Bengaluru',
          bio: 'Mentors engineers in production LLM pipelines, deep learning architectures, and scalable MLOps workflows.',
          avatarUrl:
            'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80',
          skills: ['PyTorch', 'RAG Pipelines', 'MLOps', 'Python'],
          experienceYears: 13,
          isFeatured: true
        },
        {
          fullName: 'Rohan Malhotra',
          roleTitle: 'Staff Full-Stack Cloud Architect',
          pedigree: 'Ex-Amazon Senior SDE',
          education: 'B.Tech CSE, NIT Surathkal',
          bio: 'Specializes in high-throughput Node.js microservices, Next.js enterprise applications, and MongoDB performance.',
          avatarUrl:
            'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
          skills: ['Next.js', 'Node.js', 'MongoDB', 'System Design'],
          experienceYears: 11,
          isFeatured: true
        }
      ]
    }
  },
  { timestamps: true, collection: 'settings' }
);

export const SettingModel = mongoose.model<ISetting>('Setting', settingSchema);
