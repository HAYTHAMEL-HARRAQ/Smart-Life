import React from 'react';
import {
  MessageSquare,
  Plus,
  Settings,
  Globe,
  Clock,
  Sparkles,
  ChevronRight,
  Star,
  Zap,
  User,
  LogOut,
  HelpCircle,
} from 'lucide-react';

const RECENT_CHATS = [
  { id: 1, title: 'Crystal Nebula World', time: '2h ago', active: false },
  { id: 2, title: 'Oceanic Dream Realm', time: 'Yesterday', active: false },
  { id: 3, title: 'Neon Dystopia City', time: '3 days ago', active: false },
  { id: 4, title: 'Ancient Forest Kingdom', time: 'Last week', active: false },
];

export default function Sidebar({ activeTab, onTabChange, currentChatTitle, onNewChat }) {
  return (
    <aside className="w-64 flex-shrink-0 flex flex-col glass-strong border-r border-white/[0.06] relative z-10">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="relative w-9 h-9 flex-shrink-0">
            <div className="absolute inset-0 rounded-xl bg-cosmos-gradient opacity-90" />
            <div className="absolute inset-0 rounded-xl flex items-center justify-center">
              <Sparkles size={18} className="text-white" />
            </div>
            <div className="absolute -inset-0.5 rounded-xl bg-cosmos-gradient opacity-30 blur-sm" />
          </div>
          <div>
            <h1 className="font-display font-bold text-base text-white tracking-wide leading-none">
              SMART<span className="gradient-text">LIFE</span>
            </h1>
            <p className="text-[10px] text-white/30 mt-0.5 tracking-widest uppercase">World Builder</p>
          </div>
        </div>
      </div>

      {/* New Chat Button */}
      <div className="px-3 pt-4 pb-2">
        <button
          onClick={onNewChat}
          className="btn-primary w-full flex items-center justify-center gap-2 py-2.5"
        >
          <Plus size={16} />
          <span>New World</span>
        </button>
      </div>

      {/* Navigation */}
      <nav className="px-3 py-2 space-y-1">
        <button
          onClick={() => onTabChange('chat')}
          className={`nav-item w-full text-left ${activeTab === 'chat' ? 'active' : ''}`}
        >
          <MessageSquare size={16} className="flex-shrink-0" />
          <span>Chat</span>
          {activeTab === 'chat' && <ChevronRight size={14} className="ml-auto opacity-60" />}
        </button>
        <button
          onClick={() => onTabChange('workspace')}
          className={`nav-item w-full text-left ${activeTab === 'workspace' ? 'active' : ''}`}
        >
          <Globe size={16} className="flex-shrink-0" />
          <span>World Workspace</span>
          {activeTab === 'workspace' && <ChevronRight size={14} className="ml-auto opacity-60" />}
        </button>
        <button
          onClick={() => onTabChange('settings')}
          className={`nav-item w-full text-left ${activeTab === 'settings' ? 'active' : ''}`}
        >
          <Settings size={16} className="flex-shrink-0" />
          <span>World Settings</span>
          {activeTab === 'settings' && <ChevronRight size={14} className="ml-auto opacity-60" />}
        </button>
      </nav>

      {/* Divider */}
      <div className="mx-3 my-2 border-t border-white/[0.06]" />

      {/* Recent Chats */}
      <div className="px-3 flex-1 overflow-hidden flex flex-col min-h-0">
        <div className="flex items-center gap-2 px-1 mb-2">
          <Clock size={12} className="text-white/30" />
          <span className="text-[10px] uppercase tracking-widest text-white/30 font-medium">Recent</span>
        </div>
        <div className="flex-1 overflow-y-auto space-y-0.5 pr-1">
          {currentChatTitle && (
            <div className="nav-item active flex-col items-start gap-1 py-2.5 cursor-default">
              <div className="flex items-center gap-2 w-full">
                <Star size={12} className="text-cosmos-300 flex-shrink-0" />
                <span className="truncate text-xs font-medium">{currentChatTitle}</span>
              </div>
              <span className="text-[10px] text-white/30 pl-5">Now</span>
            </div>
          )}
          {RECENT_CHATS.map((chat) => (
            <div key={chat.id} className="nav-item group flex-col items-start gap-0.5 py-2">
              <span className="truncate text-xs w-full">{chat.title}</span>
              <span className="text-[10px] text-white/30">{chat.time}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom section */}
      <div className="px-3 pb-4 pt-2 border-t border-white/[0.06] mt-2 space-y-1">
        <button className="nav-item w-full text-left">
          <HelpCircle size={15} className="flex-shrink-0" />
          <span>Help & Docs</span>
        </button>
        {/* User info */}
        <div className="flex items-center gap-3 px-3 py-2.5 mt-1 rounded-xl glass-subtle">
          <div className="w-7 h-7 rounded-full bg-cosmos-gradient flex items-center justify-center flex-shrink-0">
            <User size={13} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-white/80 truncate">Creator</p>
            <div className="flex items-center gap-1 mt-0.5">
              <Zap size={9} className="text-aurora-400" />
              <span className="text-[10px] text-aurora-400 font-medium">Pro Plan</span>
            </div>
          </div>
          <button className="btn-ghost p-1.5">
            <LogOut size={13} />
          </button>
        </div>
      </div>
    </aside>
  );
}
