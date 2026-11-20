import React from 'react';
import {
  Settings,
  Globe,
  Wind,
  Palette,
  Wand2,
  ChevronRight,
  Sparkles,
  Mountain,
  Cpu,
  Trees,
  Moon,
  Sun,
  CloudRain,
  Flame,
  Snowflake,
  Zap,
} from 'lucide-react';

const ENVIRONMENTS = [
  { id: 'fantasy', label: 'Fantasy', icon: <Sparkles size={14} />, color: 'cosmos' },
  { id: 'realistic', label: 'Realistic', icon: <Mountain size={14} />, color: 'aurora' },
  { id: 'futuristic', label: 'Futuristic', icon: <Cpu size={14} />, color: 'nebula' },
  { id: 'nature', label: 'Nature', icon: <Trees size={14} />, color: 'emerald' },
];

const MOODS = [
  { id: 'mysterious', label: 'Mysterious', icon: <Moon size={13} /> },
  { id: 'epic', label: 'Epic', icon: <Flame size={13} /> },
  { id: 'serene', label: 'Serene', icon: <Sun size={13} /> },
  { id: 'dramatic', label: 'Dramatic', icon: <CloudRain size={13} /> },
  { id: 'ethereal', label: 'Ethereal', icon: <Sparkles size={13} /> },
  { id: 'desolate', label: 'Desolate', icon: <Snowflake size={13} /> },
];

const ATMOSPHERES = [
  'Dense jungle canopy', 'Alien twin moons', 'Perpetual golden hour',
  'Electric storm rings', 'Endless aurora', 'Volcanic twilight',
];

function SectionHeader({ icon, title, subtitle }) {
  return (
    <div className="flex items-start gap-3 mb-4">
      <div className="w-8 h-8 rounded-lg bg-cosmos-500/15 border border-cosmos-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
        {icon}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-white/85">{title}</h3>
        {subtitle && <p className="text-[11px] text-white/35 mt-0.5">{subtitle}</p>}
      </div>
    </div>
  );
}

export default function WorldSettings({ settings, onChange }) {
  const update = (key, value) => onChange({ ...settings, [key]: value });

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06] glass-strong flex-shrink-0">
        <div className="flex items-center gap-3">
          <Settings size={18} className="text-cosmos-300" />
          <div>
            <h2 className="text-sm font-semibold text-white/90">World Settings</h2>
            <p className="text-[10px] text-white/30">Configure your world's identity and feel</p>
          </div>
        </div>
        <button className="btn-secondary text-xs flex items-center gap-1.5">
          Save Preset <ChevronRight size={12} />
        </button>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">

        {/* World Name */}
        <section>
          <SectionHeader
            icon={<Globe size={15} className="text-cosmos-300" />}
            title="World Name"
            subtitle="Give your world an identity"
          />
          <div className="relative">
            <input
              type="text"
              value={settings.name || ''}
              onChange={(e) => update('name', e.target.value)}
              placeholder="e.g. Aethoria, Neon Kyoto, The Verdant Deep…"
              className="w-full bg-transparent glass border border-white/[0.09] rounded-xl px-4 py-3 text-sm text-white/85 placeholder-white/25 focus:outline-none focus:border-cosmos-500/50 transition-colors"
            />
          </div>
        </section>

        {/* Environment Style */}
        <section>
          <SectionHeader
            icon={<Palette size={15} className="text-aurora-400" />}
            title="Environment Style"
            subtitle="The visual and thematic foundation of your world"
          />
          <div className="grid grid-cols-2 gap-3">
            {ENVIRONMENTS.map((env) => {
              const isSelected = settings.environment === env.id;
              return (
                <button
                  key={env.id}
                  onClick={() => update('environment', env.id)}
                  className={`flex items-center gap-3 p-3.5 rounded-xl text-left transition-all duration-200 border ${
                    isSelected
                      ? 'bg-cosmos-500/15 border-cosmos-500/40 text-cosmos-200'
                      : 'glass border-white/[0.07] text-white/50 hover:border-white/15 hover:text-white/75'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    isSelected ? 'bg-cosmos-500/30' : 'bg-white/5'
                  }`}>
                    {env.icon}
                  </div>
                  <span className="text-sm font-medium">{env.label}</span>
                  {isSelected && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-cosmos-300" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Mood & Atmosphere */}
        <section>
          <SectionHeader
            icon={<Wind size={15} className="text-nebula-400" />}
            title="Mood & Atmosphere"
            subtitle="The emotional tone of your world"
          />
          <div className="flex flex-wrap gap-2">
            {MOODS.map((mood) => {
              const isSelected = settings.mood === mood.id;
              return (
                <button
                  key={mood.id}
                  onClick={() => update('mood', mood.id)}
                  className={`env-chip flex items-center gap-1.5 ${isSelected ? 'selected' : ''}`}
                >
                  {mood.icon}
                  {mood.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Atmospheric Details */}
        <section>
          <SectionHeader
            icon={<Moon size={15} className="text-white/40" />}
            title="Atmospheric Details"
            subtitle="Distinctive features of the sky and environment"
          />
          <div className="flex flex-wrap gap-2">
            {ATMOSPHERES.map((atm) => {
              const isSelected = settings.atmosphere === atm;
              return (
                <button
                  key={atm}
                  onClick={() => update('atmosphere', isSelected ? '' : atm)}
                  className={`env-chip ${isSelected ? 'selected' : ''}`}
                >
                  {atm}
                </button>
              );
            })}
          </div>
        </section>

        {/* Custom Description */}
        <section>
          <SectionHeader
            icon={<Wand2 size={15} className="text-cosmos-300" />}
            title="Additional Details"
            subtitle="Any other qualities to guide the AI"
          />
          <textarea
            value={settings.description || ''}
            onChange={(e) => update('description', e.target.value)}
            placeholder="Describe unique laws of nature, history, inhabitants, or aesthetic details…"
            rows={4}
            className="w-full bg-transparent glass border border-white/[0.09] rounded-xl px-4 py-3 text-sm text-white/85 placeholder-white/25 focus:outline-none focus:border-cosmos-500/50 transition-colors resize-none leading-relaxed"
          />
        </section>

        {/* Summary preview */}
        {(settings.name || settings.environment || settings.mood) && (
          <section className="animate-slideUp">
            <div className="glass rounded-xl p-4 border border-cosmos-500/20">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles size={13} className="text-cosmos-300" />
                <span className="text-xs font-semibold text-cosmos-200">World Summary</span>
              </div>
              <p className="text-xs text-white/50 leading-relaxed">
                {[
                  settings.name && `"${settings.name}"`,
                  settings.environment && `a ${settings.environment} world`,
                  settings.mood && `with a ${settings.mood} atmosphere`,
                  settings.atmosphere && `featuring ${settings.atmosphere.toLowerCase()}`,
                ].filter(Boolean).join(' — ')}
              </p>
            </div>
          </section>
        )}
      </div>

      {/* Generate button */}
      <div className="px-6 py-4 border-t border-white/[0.06] glass-strong flex-shrink-0">
        <button className="btn-primary w-full flex items-center justify-center gap-2 py-3">
          <Zap size={17} />
          Generate World
          <span className="text-white/50 text-xs ml-1">(visual demo)</span>
        </button>
        <p className="text-center text-[10px] text-white/20 mt-2">
          3D generation engine will be wired here · Qwen integration coming soon
        </p>
      </div>
    </div>
  );
}
