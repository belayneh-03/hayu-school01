import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, BookOpen } from 'lucide-react';
import type {
  AnalyticsOverview,
  Announcement,
  NavSection,
  SchoolSettings,
} from '../../types/school';

const HEADER_BACKGROUND_IMAGE = '/assets/aistudio/5888777540577464386_121_f60a0dd1.jpg';

interface OverviewViewProps {
  settings: SchoolSettings | null;
  analytics: AnalyticsOverview | null;
  analyticsLoading: boolean;
  announcements: Announcement[];
  isAdmin: boolean;
  isStudent?: boolean;
  classCount?: number;
  isEmpty: boolean;
  seeding: boolean;
  onLoadSample: () => void;
  onNavigate: (section: NavSection) => void;
  onSelectGrade: (grade: string) => void;
}

function formatMoney(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function OverviewView({
  settings,
  analytics,
  analyticsLoading,
  announcements,
  isAdmin,
  isStudent = false,
  classCount = 0,
  isEmpty,
  seeding,
  onLoadSample,
  onNavigate,
  onSelectGrade,
}: OverviewViewProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const schoolName = settings?.schoolName || 'Alderbrook Academy';
  const termLine = `${settings?.academicYear || '2026-2027'} · ${settings?.currentTerm || 'Term 2'}`;

  if (isStudent) {
    const importantCount = announcements.filter((a) => a.priority === 'important').length;
    return (
      <div className="space-y-6">
        {/* School Header Strip */}
        <div className="relative rounded-lg overflow-hidden border border-[#E4E7EC] h-44 sm:h-48 bg-[#1B365D]">
          {!imgFailed ? (
            <img
              src={HEADER_BACKGROUND_IMAGE}
              alt="Hayu School header background"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-r from-[#1B365D] to-[#2C4F7C]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/85 via-[#0F172A]/55 to-[#0F172A]/20" />
          <div className="absolute inset-0 px-6 sm:px-8 flex flex-col justify-center sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="text-white max-w-xl">
              <p className="text-xs text-white/80 font-medium mb-1">{termLine}</p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
                {schoolName}
              </h1>
              {settings?.address ? (
                <p className="text-xs text-white/75 mt-1.5 truncate">{settings.address}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('classes')}
                className="px-4 py-2 text-sm font-medium text-white bg-white/15 border border-white/30 rounded-md hover:bg-white/25 transition-colors whitespace-nowrap cursor-pointer"
              >
                View classes
              </button>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-white rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap cursor-pointer"
              >
                View announcements
              </button>
            </div>
          </div>
        </div>

        {/* Student Notices Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="bg-white border border-[#E4E7EC] rounded-lg p-5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-[#64748B]">Classes</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-2">
              {classCount}
            </p>
            <p className="text-xs text-[#64748B] mt-1.5">View schedule (read-only)</p>
          </button>
          <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
            <p className="text-xs font-medium text-[#64748B]">School Announcements</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-2">
              {announcements.length}
            </p>
            <p className="text-xs text-[#64748B] mt-1.5">Posted for all students</p>
          </div>
          <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
            <p className="text-xs font-medium text-[#64748B]">Important Notices</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-2">
              {importantCount}
            </p>
            <p className="text-xs text-[#64748B] mt-1.5">Marked as high priority</p>
          </div>
        </div>

        {/* Recent Announcements */}
        <div className="bg-white border border-[#E4E7EC] rounded-lg flex flex-col">
          <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F172A]">Recent Announcements</h2>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
            >
              View all
            </button>
          </div>
          {announcements.length > 0 ? (
            <div className="divide-y divide-[#E4E7EC]">
              {announcements.slice(0, 6).map((ann) => (
                <div key={ann.id} className="px-6 py-4">
                  <div className="text-xs text-[#64748B] flex items-center gap-1.5 mb-1">
                    <span className={ann.priority === 'important' ? 'text-[#B91C1C] font-medium' : ''}>
                      {ann.priority === 'important' ? 'Important' : 'Notice'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{ann.audience}</span>
                    <span aria-hidden="true">·</span>
                    <span>By {ann.authorName}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#0F172A] leading-snug">{ann.title}</p>
                  <p className="text-xs text-[#475569] mt-1 whitespace-pre-wrap">{ann.body}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-6 py-10 text-sm text-[#64748B] text-center">
              No announcements posted yet.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Architectural School Header Strip */}
      <div className="relative rounded-lg overflow-hidden border border-[#E4E7EC] h-44 sm:h-48 bg-[#1B365D]">
        {!imgFailed ? (
          <img
            src={HEADER_BACKGROUND_IMAGE}
            alt="Hayu School header background"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-r from-[#1B365D] to-[#2C4F7C]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/85 via-[#0F172A]/55 to-[#0F172A]/20" />
        <div className="absolute inset-0 px-6 sm:px-8 flex flex-col justify-center sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="text-white max-w-xl">
            <p className="text-xs text-white/80 font-medium mb-1">{termLine}</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
              {schoolName}
            </h1>
            {settings?.address ? (
              <p className="text-xs text-white/75 mt-1.5 truncate">{settings.address}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-white rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap cursor-pointer"
            >
              Take attendance
            </button>
          </div>
        </div>
      </div>

      {/* Empty State Onboarding Banner */}
      {isEmpty ? (
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="max-w-lg">
            <div className="flex items-center gap-2 text-[#1B365D] mb-2">
              <BookOpen className="w-5 h-5" />
              <h2 className="text-lg font-semibold text-[#0F172A]">Set up your school directory</h2>
            </div>
            <p className="text-sm text-[#475569] leading-relaxed">
              Your database is connected and empty. Add your own teachers, classes, and students, or load a small sample dataset to explore attendance, gradebooks, transcripts, and fee ledgers immediately.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={onLoadSample}
                disabled={seeding}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {seeding ? 'Loading sample data...' : 'Load sample data'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap cursor-pointer"
            >
              Add first student
            </button>
          </div>
        </div>
      ) : null}

      {/* KPI Strip — Tabular Numerals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">Active Students</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-2">
            {analyticsLoading ? '—' : analytics?.totals.activeStudents ?? 0}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5 tabular-nums">
            {analytics?.totals.totalClasses ?? 0} classes · {analytics?.totals.capacityFillRate ?? 0}% capacity
          </p>
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">Faculty Members</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-2">
            {analyticsLoading ? '—' : analytics?.totals.activeTeachers ?? 0}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5 tabular-nums">
            {analytics?.totals.totalTeachers ?? 0} total on roster
          </p>
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">Attendance Rate</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-2">
            {analyticsLoading ? '—' : `${analytics?.totals.attendanceRate ?? 0}%`}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5 tabular-nums">
            Avg GPA {analytics?.totals.averageGpa.toFixed(2) ?? '0.00'} · {analytics?.totals.averageScorePct ?? 0}% score
          </p>
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">Tuition Collected</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-2">
            {analyticsLoading ? '—' : formatMoney(analytics?.fees.totalCollected ?? 0)}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5 tabular-nums">
            {analytics?.fees.collectionRate ?? 0}% of {formatMoney(analytics?.fees.totalBilled ?? 0)} billed
          </p>
        </div>
      </div>

      {/* Classification by Grade Level: Grade 9, 10, 11, 12 */}
      <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Classification by Grade Level</h2>
            <p className="text-xs text-[#64748B] mt-0.5">Select a grade to view students enrolled in Grade 9, 10, 11, or 12</p>
          </div>
          <button
            type="button"
            onClick={() => onSelectGrade('all')}
            className="text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
          >
            View all students
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E4E7EC]">
          {(analytics?.gradeLevelBreakdown || [
            { gradeLevel: 'Grade 9', students: 0, activeStudents: 0, classes: 0, attendanceRate: 0, averageScorePct: 0, averageGpa: 0 },
            { gradeLevel: 'Grade 10', students: 0, activeStudents: 0, classes: 0, attendanceRate: 0, averageScorePct: 0, averageGpa: 0 },
            { gradeLevel: 'Grade 11', students: 0, activeStudents: 0, classes: 0, attendanceRate: 0, averageScorePct: 0, averageGpa: 0 },
            { gradeLevel: 'Grade 12', students: 0, activeStudents: 0, classes: 0, attendanceRate: 0, averageScorePct: 0, averageGpa: 0 },
          ]).map((row) => (
            <button
              key={row.gradeLevel}
              type="button"
              onClick={() => onSelectGrade(row.gradeLevel)}
              className="p-5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#0F172A]">{row.gradeLevel}</span>
                <span className="text-xs font-mono tabular-nums text-[#64748B]">
                  {row.classes} {row.classes === 1 ? 'class' : 'classes'}
                </span>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#1B365D] mt-2">
                {row.activeStudents}
                <span className="text-xs font-sans font-normal text-[#64748B] ml-1.5">active</span>
              </p>
              <p className="text-xs text-[#64748B] mt-2 tabular-nums">
                Att. {row.attendanceRate}% · GPA {row.averageGpa.toFixed(2)} ({row.averageScorePct}%)
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Daily Attendance Rate</h2>
              <p className="text-xs text-[#64748B] mt-0.5">Percentage present or excused across recorded dates</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
            >
              Roll call
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {analytics && analytics.attendanceTrend.length > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.attendanceTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4E7EC" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={{ stroke: '#E4E7EC' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit="%" />
                  <Tooltip
                    contentStyle={{ borderColor: '#E4E7EC', borderRadius: 6, fontSize: 12 }}
                    formatter={(val) => [`${val ?? 0}%`, 'Rate']}
                  />
                  <Area type="monotone" dataKey="rate" stroke="#1B365D" strokeWidth={2} fill="#1B365D" fillOpacity={0.12} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-sm text-[#64748B] border-t border-[#E4E7EC]">
              No attendance records logged yet.
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-lg p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Grade Distribution</h2>
              <p className="text-xs text-[#64748B] mt-0.5">Assessment scores grouped by letter band</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('grades')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
            >
              Gradebook
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {analytics && analytics.gradeDistribution.some((b) => b.count > 0) ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.gradeDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4E7EC" vertical={false} />
                  <XAxis dataKey="band" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={{ stroke: '#E4E7EC' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderColor: '#E4E7EC', borderRadius: 6, fontSize: 12 }} />
                  <Bar dataKey="count" name="Scores" fill="#334E73" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-sm text-[#64748B] border-t border-[#E4E7EC]">
              No grade entries recorded yet.
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Class Capacity & Recent Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F172A]">Class Enrollment</h2>
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
            >
              Manage classes
            </button>
          </div>
          {analytics && analytics.classBreakdown.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E4E7EC] text-left text-xs font-medium text-[#64748B] bg-[#F8FAFC]">
                    <th className="px-6 py-3">Class</th>
                    <th className="px-4 py-3">Grade</th>
                    <th className="px-4 py-3 text-right">Enrolled</th>
                    <th className="px-6 py-3 text-right">Capacity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {analytics.classBreakdown.map((cls) => (
                    <tr key={cls.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-6 py-3 font-medium text-[#0F172A]">{cls.name}</td>
                      <td className="px-4 py-3 text-[#475569]">{cls.gradeLevel}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F172A]">
                        {cls.enrolled} / {cls.capacity}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <div className="inline-flex items-center gap-2 justify-end">
                          <div className="w-20 h-1.5 bg-[#E4E7EC] rounded-sm overflow-hidden">
                            <div
                              className="h-full bg-[#1B365D]"
                              style={{ width: `${cls.fillRate}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-xs text-[#475569] w-9 text-right">
                            {cls.fillRate}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 py-10 text-sm text-[#64748B] text-center">
              No classes created yet.
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-lg flex flex-col">
          <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F172A]">Recent Notices</h2>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
            >
              View all
            </button>
          </div>
          {announcements.length > 0 ? (
            <div className="divide-y divide-[#E4E7EC] flex-1">
              {announcements.slice(0, 4).map((ann) => (
                <div key={ann.id} className="px-6 py-4">
                  <div className="text-xs text-[#64748B] flex items-center gap-1.5 mb-1">
                    <span className={ann.priority === 'important' ? 'text-[#B91C1C] font-medium' : ''}>
                      {ann.priority === 'important' ? 'Important' : 'Notice'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{ann.audience}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#0F172A] leading-snug">{ann.title}</p>
                  <p className="text-xs text-[#475569] mt-1 line-clamp-2">{ann.body}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-6 py-10 text-sm text-[#64748B] text-center">
              No announcements posted.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
