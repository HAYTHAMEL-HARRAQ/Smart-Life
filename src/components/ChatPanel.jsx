import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Sparkles,
  Mic,
  Paperclip,
  ChevronDown,
  Wand2,
  Globe,
  Stars,
  TreePine,
  Cpu,
  Loader2,
  Box,
  Shuffle,
  Target,
} from 'lucide-react';
import MessageBubble from './MessageBubble';
import { sendMessage, generateScene } from '../services/api';

const SUGGESTED_PROMPTS = [
  {
    icon: <Sparkles size={16} className="text-amber-400" />,
    title: 'Cozy Bedroom at Sunset',
    text: 'Create a cozy bedroom at sunset with soft amber lighting, double bed, wooden furniture, and evening glow through the window.',
  },
  {
    icon: <Stars size={16} className="text-cosmos-300" />,
    title: 'Cosmic Dreamscape',
    text: 'A world beyond the stars where gravity bends time and floating crystal cities drift through nebulae.',
  },
  {
    icon: <TreePine size={16} className="text-emerald-400" />,
    title: 'Ancient Forest',
    text: 'An ancient forest kingdom where trees are centuries old and nature spirits guide wandering souls.',
  },
  {
    icon: <Cpu size={16} className="text-aurora-400" />,
    title: 'Cyber Metropolis',
    text: 'A neon-lit cyberpunk city where AI and humans coexist in towering megastructures above the clouds.',
  },
  {
    icon: <Globe size={16} className="text-nebula-400" />,
    title: 'Ocean Realm',
    text: 'Vast underwater civilizations with bioluminescent architecture and telepathic sea creatures.',
  },
];

function getTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content: "Welcome to SMARTLIFE. I'm your AI world-builder, ready to bring your imagination to life. Describe the world you've been dreaming of — its landscapes, inhabitants, atmosphere, and laws of nature. Let's create something extraordinary together.",
  time: getTime(),
};

export default function ChatPanel({
  worldSettings,
  onWorldNameUpdate,
  onOpenWorkspace,
  onSceneGenerated,
  onSceneGenerating,
}) {
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingScene, setIsGeneratingScene] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [chatTitle, setChatTitle] = useState(null);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const textareaRef = useRef(null);

  const scrollToBottom = (smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  };

  useEffect(() => {
    scrollToBottom(false);
  }, [messages]);

  const handleScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    setShowScrollBtn(scrollHeight - scrollTop - clientHeight > 120);
  };

  const handleSend = async (text) => {
    const content = (text || input).trim();
    if (!content || isLoading) return;

    // Set a chat title from the first message
    if (messages.length === 1 && !chatTitle) {
      const title = content.length > 40 ? content.slice(0, 37) + '…' : content;
      setChatTitle(title);
      if (onWorldNameUpdate) onWorldNameUpdate(title);
    }

    const userMsg = { id: Date.now(), role: 'user', content, time: getTime() };
    const typingMsg = { id: 'typing', role: 'assistant', typing: true, time: '' };

    setMessages((prev) => [...prev, userMsg, typingMsg]);
    setInput('');
    setIsLoading(true);

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    try {
      const history = messages.map((m) => ({ role: m.role, content: m.content || '' }));
      const response = await sendMessage(content, history, worldSettings);

      const aiMsg = {
        id: Date.now() + 1,
        role: 'assistant',
        content: response,
        time: getTime(),
      };
      setMessages((prev) => prev.filter((m) => m.id !== 'typing').concat(aiMsg));

      // Signal that we're generating a scene
      setIsGeneratingScene(true);
      if (onSceneGenerating) onSceneGenerating(true);

      // Add a scene-generating status message
      const sceneStatusId = `scene-status-${Date.now()}`;
      const scenePrompt = [
        content,
        worldSettings?.environment && `Visual style: ${worldSettings.environment}.`,
        worldSettings?.mood && `Mood: ${worldSettings.mood}.`,
        worldSettings?.atmosphere && `Atmosphere: ${worldSettings.atmosphere}.`,
        worldSettings?.description,
      ].filter(Boolean).join('\n');
      const sceneStatusMsg = {
        id: sceneStatusId,
        role: 'system',
        sceneStatus: 'generating',
        sourcePrompt: scenePrompt,
        time: getTime(),
      };
      setMessages((prev) => [...prev, sceneStatusMsg]);

      try {
        const result = await generateScene(scenePrompt);

        // Pass the generated scene plan up to the parent
        if (result?.scene_plan && onSceneGenerated) {
          onSceneGenerated(result.scene_plan);
        }

        // Update the status message to "ready"
        setMessages((prev) =>
          prev.map((m) =>
            m.id === sceneStatusId
              ? {
                  ...m,
                  sceneStatus: 'ready',
                  worldName: result?.scene_plan?.world_name || 'Your World',
                  sceneNote: result?.scene_plan?._meta?.limitations?.join(' '),
                  seed: result?.scene_plan?._meta?.seed,
                }
              : m
          )
        );
      } catch (sceneErr) {
        console.error('Scene generation failed:', sceneErr);
        // Update the status message to "error"
        setMessages((prev) =>
          prev.map((m) =>
            m.id === sceneStatusId
              ? { ...m, sceneStatus: 'error' }
              : m
          )
        );
      } finally {
        setIsGeneratingScene(false);
        if (onSceneGenerating) onSceneGenerating(false);
      }
    } catch {
      const errMsg = {
        id: Date.now() + 1,
        role: 'assistant',
        content: 'Something went wrong connecting to the AI. Please try again.',
        time: getTime(),
      };
      setMessages((prev) => prev.filter((m) => m.id !== 'typing').concat(errMsg));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSceneVariation = async (sceneId, style) => {
    if (isGeneratingScene) return;
    const sceneMessage = messages.find((message) => message.id === sceneId);
    if (!sceneMessage?.sourcePrompt) return;

    const seed = style === 'layout'
      ? crypto.getRandomValues(new Uint32Array(1))[0]
      : sceneMessage.seed;
    setIsGeneratingScene(true);
    if (onSceneGenerating) onSceneGenerating(true);
    setMessages((prev) =>
      prev.map((message) =>
        message.id === sceneId
          ? { ...message, sceneStatus: 'generating', sceneNote: '' }
          : message
      )
    );

    try {
      const result = await generateScene(
        sceneMessage.sourcePrompt,
        'Generated World',
        { style, seed },
      );
      if (result?.scene_plan && onSceneGenerated) {
        onSceneGenerated(result.scene_plan);
      }
      setMessages((prev) =>
        prev.map((message) =>
          message.id === sceneId
            ? {
                ...message,
                sceneStatus: 'ready',
                worldName: result?.scene_plan?.world_name || 'Your World',
                sceneNote: result?.scene_plan?._meta?.limitations?.join(' '),
                seed: result?.scene_plan?._meta?.seed,
              }
            : message
        )
      );
    } catch (error) {
      console.error('Scene variation failed:', error);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === sceneId
            ? { ...message, sceneStatus: 'error' }
            : message
        )
      );
    } finally {
      setIsGeneratingScene(false);
      if (onSceneGenerating) onSceneGenerating(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleTextareaChange = (e) => {
    setInput(e.target.value);
    // Auto-resize
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px';
  };

  const isFirstMessage = messages.length === 1;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden relative">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06] glass-strong flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse-slow" />
            <div className="absolute inset-0 w-2 h-2 rounded-full bg-emerald-400 blur-sm opacity-60" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white/90">
              {chatTitle || 'New World Session'}
            </h2>
            <p className="text-[10px] text-white/30">Chat uses demo replies · scene planner supports local Hugging Face</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onOpenWorkspace && (
            <button
              onClick={onOpenWorkspace}
              className="btn-primary text-xs flex items-center gap-1.5 py-1.5 px-3 shadow-glow-cosmos"
              title="Switch to 3D World Workspace"
            >
              <Globe size={13} />
              <span>3D Workspace</span>
            </button>
          )}
          <div className="px-2.5 py-1 rounded-lg text-[10px] font-medium tracking-wide uppercase"
            style={{ background: 'rgba(124,58,237,0.15)', border: '1px solid rgba(124,58,237,0.3)', color: '#a78bfa' }}>
            Chat Demo
          </div>
          <button className="btn-ghost">
            <Wand2 size={16} />
          </button>
        </div>
      </div>

      {/* Messages area */}
      <div
        ref={messagesContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-6 py-6 space-y-5"
      >
        {/* Welcome / suggested prompts shown only before any user message */}
        {isFirstMessage && (
          <div className="animate-fadeIn">
            {/* Hero welcome */}
            <div className="text-center mb-10 pt-4">
              <div className="relative inline-flex mb-4">
                <div className="w-16 h-16 rounded-2xl bg-cosmos-gradient flex items-center justify-center">
                  <Sparkles size={28} className="text-white" />
                </div>
                <div className="absolute -inset-1 rounded-2xl bg-cosmos-gradient opacity-30 blur-md" />
              </div>
              <h2 className="font-display text-2xl font-bold text-white mb-2">
                What world will you <span className="gradient-text">create today?</span>
              </h2>
              <p className="text-sm text-white/45 max-w-md mx-auto leading-relaxed">
                Describe your dream world in any level of detail. I'll help shape it into something vivid and extraordinary.
              </p>
            </div>

            {/* Suggested prompts */}
            <div className="grid grid-cols-2 gap-3 max-w-2xl mx-auto">
              {SUGGESTED_PROMPTS.map((prompt, i) => (
                <button
                  key={i}
                  onClick={() => handleSend(prompt.text)}
                  className="text-left p-4 rounded-2xl glass border border-white/[0.07] hover:border-cosmos-500/40 transition-all duration-200 group hover:bg-cosmos-500/5"
                >
                  <div className="flex items-center gap-2 mb-2">
                    {prompt.icon}
                    <span className="text-xs font-semibold text-white/70 group-hover:text-white/90">{prompt.title}</span>
                  </div>
                  <p className="text-xs text-white/40 leading-relaxed line-clamp-2 group-hover:text-white/60">
                    {prompt.text}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Message list */}
        <div className="space-y-5 max-w-3xl mx-auto w-full">
          {messages.map((msg, i) => {
            // Render scene status messages inline
            if (msg.role === 'system' && msg.sceneStatus) {
              return (
                <SceneStatusCard
                  key={msg.id}
                  status={msg.sceneStatus}
                  worldName={msg.worldName}
                  note={msg.sceneNote}
                  seed={msg.seed}
                  isGenerating={isGeneratingScene}
                  onVariation={(style) => handleSceneVariation(msg.id, style)}
                  onOpenWorkspace={onOpenWorkspace}
                />
              );
            }
            return (
              <MessageBubble
                key={msg.id}
                message={msg}
                isLast={i === messages.length - 1}
              />
            );
          })}
        </div>

        <div ref={messagesEndRef} />
      </div>

      {/* Scroll to bottom button */}
      {showScrollBtn && (
        <button
          onClick={() => scrollToBottom()}
          className="absolute bottom-24 right-6 w-8 h-8 rounded-full glass border border-white/10 flex items-center justify-center animate-fadeIn hover:border-cosmos-500/40 transition-colors"
        >
          <ChevronDown size={16} className="text-white/60" />
        </button>
      )}

      {/* Input area */}
      <div className="flex-shrink-0 px-6 pb-6 pt-3 border-t border-white/[0.06]">
        <div className="max-w-3xl mx-auto">
          <div
            className="glass rounded-2xl border border-white/[0.09] focus-within:border-cosmos-500/50 transition-all duration-300 focus-within:shadow-[0_0_20px_rgba(124,58,237,0.15)]"
          >
            <div className="flex items-end gap-3 p-3 pl-4">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleTextareaChange}
                onKeyDown={handleKeyDown}
                placeholder="Describe your dream… a moonlit forest, a futuristic lab, a floating island city…"
                rows={1}
                disabled={isLoading}
                className="flex-1 bg-transparent text-sm text-white/85 placeholder-white/25 resize-none focus:outline-none leading-relaxed min-h-[24px] max-h-[160px] py-0.5 disabled:opacity-50"
              />
              <div className="flex items-center gap-1 flex-shrink-0 pb-0.5">
                <button className="btn-ghost p-2 text-white/30 hover:text-white/60">
                  <Paperclip size={15} />
                </button>
                <button className="btn-ghost p-2 text-white/30 hover:text-white/60">
                  <Mic size={15} />
                </button>
                <button
                  onClick={() => handleSend()}
                  disabled={!input.trim() || isLoading}
                  className="btn-primary !px-3 !py-2.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:shadow-none disabled:hover:transform-none"
                >
                  <Send size={15} />
                </button>
              </div>
            </div>
          </div>
          <p className="text-center text-[10px] text-white/20 mt-2">
            Press <kbd className="px-1 py-0.5 rounded bg-white/5 text-white/30 font-mono text-[9px]">Enter</kbd> to send ·{' '}
            <kbd className="px-1 py-0.5 rounded bg-white/5 text-white/30 font-mono text-[9px]">Shift+Enter</kbd> for new line
          </p>
        </div>
      </div>
    </div>
  );
}


/* ─── Inline Scene Status Card ─────────────────────────────────────────────── */

function SceneStatusCard({
  status,
  worldName,
  note,
  seed,
  isGenerating,
  onVariation,
  onOpenWorkspace,
}) {
  if (status === 'generating') {
    return (
      <div className="flex items-center gap-3 px-4 py-3 rounded-2xl animate-slideUp"
        style={{
          background: 'linear-gradient(135deg, rgba(124,58,237,0.1) 0%, rgba(6,182,212,0.08) 100%)',
          border: '1px solid rgba(124,58,237,0.25)',
        }}
      >
        <div className="relative flex-shrink-0">
          <Loader2 size={18} className="text-cosmos-300 animate-spin" />
          <div className="absolute inset-0 rounded-full bg-cosmos-500/20 blur-sm" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-cosmos-200">Building your 3D world…</p>
          <p className="text-[10px] text-white/30 mt-0.5">
            Extracting objects · Planning layout · Setting atmosphere
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full bg-cosmos-400 animate-pulse" />
          <div className="w-1.5 h-1.5 rounded-full bg-aurora-400 animate-pulse" style={{ animationDelay: '0.3s' }} />
          <div className="w-1.5 h-1.5 rounded-full bg-nebula-400 animate-pulse" style={{ animationDelay: '0.6s' }} />
        </div>
      </div>
    );
  }

  if (status === 'ready') {
    return (
      <div className="flex items-center gap-3 px-4 py-3 rounded-2xl animate-slideUp"
        style={{
          background: 'linear-gradient(135deg, rgba(16,185,129,0.1) 0%, rgba(6,182,212,0.08) 100%)',
          border: '1px solid rgba(16,185,129,0.3)',
        }}
      >
        <div className="relative flex-shrink-0">
          <Box size={18} className="text-emerald-300" />
          <div className="absolute inset-0 rounded-full bg-emerald-500/20 blur-sm" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-emerald-200">
            3D scene ready — <span className="text-white/70">{worldName || 'Your World'}</span>
          </p>
          <p className={`text-[10px] mt-0.5 ${note ? 'text-amber-200/80' : 'text-white/30'}`}>
            {note || 'Your scene is rendering live in the 3D viewport →'}
          </p>
          {Number.isInteger(seed) && (
            <p className="text-[9px] text-white/20 mt-0.5">Seed {seed} · layout is reproducible</p>
          )}
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button
              onClick={() => onVariation('surreal')}
              disabled={isGenerating}
              className="btn-ghost px-2 py-1 text-[10px] disabled:opacity-40"
              title="Make the scene more surreal"
            >
              <Wand2 size={11} className="inline mr-1" /> More surreal
            </button>
            <button
              onClick={() => onVariation('faithful')}
              disabled={isGenerating}
              className="btn-ghost px-2 py-1 text-[10px] disabled:opacity-40"
              title="Focus more closely on the dream's details"
            >
              <Target size={11} className="inline mr-1" /> Closer to dream
            </button>
            <button
              onClick={() => onVariation('layout')}
              disabled={isGenerating}
              className="btn-ghost px-2 py-1 text-[10px] disabled:opacity-40"
              title="Try a different layout"
            >
              <Shuffle size={11} className="inline mr-1" /> New layout
            </button>
          </div>
        </div>
        {onOpenWorkspace && (
          <button
            onClick={onOpenWorkspace}
            className="flex-shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all duration-200"
            style={{
              background: 'rgba(16,185,129,0.2)',
              border: '1px solid rgba(16,185,129,0.35)',
              color: '#6ee7b7',
            }}
          >
            Fullscreen
          </button>
        )}
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex items-center gap-3 px-4 py-3 rounded-2xl animate-slideUp"
        style={{
          background: 'rgba(239,68,68,0.08)',
          border: '1px solid rgba(239,68,68,0.25)',
        }}
      >
        <div className="text-rose-400 flex-shrink-0">⚠</div>
        <p className="text-xs text-rose-300/80">
          Scene generation failed — the backend may be offline. Try describing your dream again.
        </p>
      </div>
    );
  }

  return null;
}
