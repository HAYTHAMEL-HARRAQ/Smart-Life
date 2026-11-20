import React from 'react';
import { User, Sparkles, Copy, ThumbsUp, ThumbsDown, RotateCcw } from 'lucide-react';

export default function MessageBubble({ message, isLast }) {
  const isUser = message.role === 'user';
  const isTyping = message.typing;

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
  };

  return (
    <div
      className={`flex gap-3 animate-slideUp ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
    >
      {/* Avatar */}
      <div className="flex-shrink-0 mt-1">
        {isUser ? (
          <div className="w-8 h-8 rounded-full bg-surface-600 border border-white/10 flex items-center justify-center">
            <User size={14} className="text-white/70" />
          </div>
        ) : (
          <div className="relative w-8 h-8">
            <div className="absolute inset-0 rounded-full bg-cosmos-gradient opacity-90" />
            <div className="absolute inset-0 rounded-full flex items-center justify-center">
              <Sparkles size={13} className="text-white" />
            </div>
            <div className="absolute -inset-0.5 rounded-full bg-cosmos-gradient opacity-40 blur-sm" />
          </div>
        )}
      </div>

      {/* Bubble */}
      <div className={`flex flex-col gap-1.5 max-w-[80%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div className="flex items-center gap-2">
          <span className={`text-[11px] font-medium tracking-wide ${isUser ? 'text-white/40' : 'text-cosmos-300'}`}>
            {isUser ? 'You' : 'SMARTLIFE AI'}
          </span>
          <span className="text-[10px] text-white/20">{message.time}</span>
        </div>

        <div
          className={`px-4 py-3 rounded-2xl text-sm leading-relaxed transition-all duration-200 ${
            isUser
              ? 'bg-cosmos-500/20 border border-cosmos-500/25 text-white/90 rounded-tr-sm'
              : 'glass border border-white/[0.07] text-white/85 rounded-tl-sm'
          }`}
        >
          {isTyping ? (
            /* Typing indicator */
            <div className="flex items-center gap-1.5 py-0.5 px-1">
              <div className="typing-dot" />
              <div className="typing-dot" />
              <div className="typing-dot" />
            </div>
          ) : (
            <p className="whitespace-pre-wrap">{message.content}</p>
          )}
        </div>

        {/* AI message actions */}
        {!isUser && !isTyping && isLast && (
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 animate-fadeIn">
            <button onClick={handleCopy} className="btn-ghost p-1.5 text-white/30 hover:text-white/70" title="Copy">
              <Copy size={12} />
            </button>
            <button className="btn-ghost p-1.5 text-white/30 hover:text-emerald-400" title="Good response">
              <ThumbsUp size={12} />
            </button>
            <button className="btn-ghost p-1.5 text-white/30 hover:text-rose-400" title="Bad response">
              <ThumbsDown size={12} />
            </button>
            <button className="btn-ghost p-1.5 text-white/30 hover:text-cosmos-300" title="Regenerate">
              <RotateCcw size={12} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
