import React from 'react';
import {
  BookOpenCheck,
  CalendarCheck,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Megaphone,
  School,
  Settings,
  Users,
  X,
  ClipboardList,
} from 'lucide-react';
import type { NavSection, UserProfile } from '../types/school';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  schoolName: string;
  profile: UserProfile;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'classes', label: 'Classes', icon: School },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'grades', label: 'Grades', icon: ClipboardList },
  { id: 'fees', label: 'Fees', icon: CreditCard },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  active,
  onSelect,
  schoolName,
  profile,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const roleLabel =
    profile.role === 'admin'
      ? 'Administrator'
      : profile.role === 'teacher'
        ? 'Teacher'
        : profile.role === 'student'
          ? 'Student'
          : 'Staff';

  const visibleNavItems =
    profile.role === 'student'
      ? NAV_ITEMS.filter(
          (item) => item.id === 'overview' || item.id === 'classes' || item.id === 'announcements',
        )
      : NAV_ITEMS;

  const content = (
    <div className="h-full flex flex-col bg-white border-r border-[#E4E7EC]">
      {/* Brand */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E4E7EC] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#1B365D] text-white flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-base tracking-tight text-[#0F172A] truncate">
            Hayu School
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* School Name Context */}
      <div className="px-5 py-3.5 border-b border-[#E4E7EC]">
        <p className="text-xs font-medium text-[#64748B]">Active School</p>
        <p className="text-sm font-semibold text-[#0F172A] truncate mt-0.5">{schoolName}</p>
      </div>

      {/* Nav Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Primary navigation">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap text-left cursor-pointer ${
                isActive
                  ? 'bg-[#1B365D] text-white'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-[#E4E7EC] shrink-0">
        <div className="mb-3 min-w-0">
          <p className="text-sm font-medium text-[#0F172A] truncate">{profile.displayName}</p>
          <p className="text-xs text-[#64748B] truncate">
            {roleLabel} · {profile.email}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-[260px] max-w-[82vw] h-full">{content}</div>
          <div className="flex-1 bg-[#0F172A]/40" onClick={onCloseMobile} aria-hidden="true" />
        </div>
      ) : null}
    </>
  );
}
