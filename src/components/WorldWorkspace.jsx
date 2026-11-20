import React, { useState, useCallback, useEffect } from 'react';
import {
  Globe,
  Zap,
  RotateCcw,
  Play,
  Cpu,
  Download,
  Info,
  X,
  Star,
  Shuffle,
  Target,
  Wand2,
} from 'lucide-react';
import WorldRenderer from './WorldRenderer';
import {
  getScenePlan,
  generateScene,
  generateDreamVideo,
  getDreamVideoStatus,
} from '../services/api';

import ASSET_CATALOGUE from '../../data/asset_catalogue.json';

const PARTICLE_COUNT = 30;
const FAVORITES_KEY = 'smartlife.saved-scenes.v1';
const particles = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
  id: i,
  x: Math.random() * 100,
  y: Math.random() * 100,
  size: Math.random() * 2 + 1,
  opacity: Math.random() * 0.5 + 0.1,
  duration: Math.random() * 4 + 3,
}));

function loadFavorites() {
  try {
    const saved = window.localStorage.getItem(FAVORITES_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed)
      ? parsed.filter((favorite) => favorite?.id && favorite?.scenePlan)
      : [];
  } catch (error) {
    console.error('Saved scenes could not be read:', error);
    return [];
  }
}

/**
 * WorldWorkspace
 *
 * Props:
 *  - worldSettings: current world settings
 *  - externalScenePlan: scene plan provided by a parent (from chat pipeline)
 *  - isExternalGenerating: true while the parent is generating a scene
 *  - compact: if true, render a minimal header (for split-view)
 */
export default function WorldWorkspace({
  worldSettings,
  externalScenePlan,
  isExternalGenerating,
  compact,
  onScenePlanChange,
}) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [scenePlan, setScenePlan] = useState(null);
  const catalogue = ASSET_CATALOGUE;
  const [showInfo, setShowInfo] = useState(false);
  const [favorites, setFavorites] = useState(loadFavorites);
  const [favoriteError, setFavoriteError] = useState('');
  const [generationError, setGenerationError] = useState('');
  const [dreamVideoUrl, setDreamVideoUrl] = useState('');
  const [dreamVideoStatus, setDreamVideoStatus] = useState(null);
  const [isGeneratingDreamVideo, setIsGeneratingDreamVideo] = useState(false);

  useEffect(() => {
    getDreamVideoStatus()
      .then(setDreamVideoStatus)
      .catch(() => setDreamVideoStatus(null));
  }, []);

  // Use the external scene plan when provided
  useEffect(() => {
    if (externalScenePlan) {
      setScenePlan(externalScenePlan);
    }
  }, [externalScenePlan]);

  // Combine internal + external generating states
  const generating = isGenerating || isExternalGenerating;

  // Also try loading from API on mount (for standalone workspace tab)
  useEffect(() => {
    if (externalScenePlan) return; // don't poll if parent is providing a plan

    const loadSceneFromAPI = async () => {
      try {
        const plan = await getScenePlan();
        if (plan) {
          console.log('Loading scene:', plan.world_name);
          setScenePlan(plan);
        }
        setGenerationError('');
      } catch (error) {
        console.error('Failed to load scene plan:', error);
        setGenerationError('Could not load the scene. Check that the backend is running and try again.');
      }
    };

    loadSceneFromAPI();
    const interval = setInterval(loadSceneFromAPI, 3000);
    return () => clearInterval(interval);
  }, [externalScenePlan]);

  const handleRefresh = useCallback(async () => {
    setIsGenerating(true);
    setGenerationError('');
    try {
      const plan = await getScenePlan();
      if (plan) setScenePlan(plan);
    } catch (error) {
      console.error('Failed to refresh scene:', error);
      setGenerationError('Could not refresh the scene. Check that the backend is running and try again.');
    } finally {
      setIsGenerating(false);
    }
  }, []);

  const handleGenerate = useCallback(() => {
    const prompt = [
      worldSettings?.description,
      worldSettings?.environment,
      worldSettings?.mood,
      worldSettings?.atmosphere,
    ].filter(Boolean).join('. ') || 'A luminous floating garden island beneath an aurora sky.';
    setIsGenerating(true);
    setGenerationError('');
    generateScene(prompt, worldSettings?.name || 'Generated World')
      .then((result) => {
        setScenePlan(result.scene_plan);
        onScenePlanChange?.(result.scene_plan);
      })
      .catch((error) => {
        console.error('Workspace scene generation failed:', error);
        setGenerationError('Could not generate the scene. Check that the backend is running and try again.');
      })
      .finally(() => setIsGenerating(false));
  }, [onScenePlanChange, worldSettings]);

  const handleVariation = useCallback(async (style) => {
    if (!scenePlan || generating) return;
    setIsGenerating(true);
    setGenerationError('');
    const seed = style === 'layout'
      ? crypto.getRandomValues(new Uint32Array(1))[0]
      : scenePlan._meta?.seed;
    try {
      const result = await generateScene(
        scenePlan._meta?.prompt || scenePlan.world_name || 'Dream World',
        'Generated World',
        { style, seed },
      );
      setScenePlan(result.scene_plan);
      onScenePlanChange?.(result.scene_plan);
    } catch (error) {
      console.error('Scene variation failed:', error);
      setGenerationError('Could not create that variation. Check the backend and try again.');
    } finally {
      setIsGenerating(false);
    }
  }, [generating, onScenePlanChange, scenePlan]);

  const sceneFavoriteId = scenePlan
    ? `${scenePlan._meta?.prompt || scenePlan.world_name}:${scenePlan._meta?.style || 'standard'}:${scenePlan._meta?.seed ?? scenePlan._meta?.generated_at ?? ''}`
    : '';
  const isFavorite = favorites.some((favorite) => favorite.id === sceneFavoriteId);

  const handleSaveFavorite = () => {
    if (!scenePlan) return;
    const nextFavorites = [
      ...favorites.filter((favorite) => favorite.id !== sceneFavoriteId),
      { id: sceneFavoriteId, name: scenePlan.world_name || 'Saved world', scenePlan },
    ].slice(-20);
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(nextFavorites));
      setFavorites(nextFavorites);
      setFavoriteError('');
    } catch (error) {
      console.error('Could not save scene:', error);
      setFavoriteError('Could not save this scene. Browser storage may be full.');
    }
  };

  const handleRestoreFavorite = (event) => {
    const favorite = favorites.find((item) => item.id === event.target.value);
    if (!favorite) return;
    setScenePlan(favorite.scenePlan);
    onScenePlanChange?.(favorite.scenePlan);
    setShowInfo(false);
  };

  const handleReset = useCallback(() => {
    setScenePlan(null);
    setShowInfo(false);
  }, []);

  const handleGenerateDreamVideo = useCallback(async () => {
    if (!scenePlan || isGeneratingDreamVideo) return;
    setIsGeneratingDreamVideo(true);
    setGenerationError('');
    try {
      const prompt = scenePlan._meta?.prompt || scenePlan.world_name || 'A dream world';
      const result = await generateDreamVideo(prompt, {
        size: '1280*704',
        seed: scenePlan._meta?.seed ?? -1,
      });
      setDreamVideoUrl(result.video_url ? `http://127.0.0.1:8000${result.video_url}` : '');
    } catch (error) {
      setGenerationError(error.message || 'Could not generate the dream video.');
    } finally {
      setIsGeneratingDreamVideo(false);
    }
  }, [isGeneratingDreamVideo, scenePlan]);

  const handleExport = useCallback(() => {
    if (!scenePlan) return;
    const blob = new Blob([JSON.stringify(scenePlan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(scenePlan.world_name || 'scene_plan').toLowerCase().replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [scenePlan]);

  const assetCount = scenePlan?.placed_assets?.length || 0;
  const moodName = scenePlan?.mood?.name || 'N/A';

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      {/* Toolbar */}
      <div className={`flex items-center justify-between border-b border-white/[0.06] glass-strong flex-shrink-0 z-10 ${compact ? 'px-4 py-3' : 'px-6 py-4'}`}>
        <div className="flex items-center gap-3">
          <Globe size={compact ? 15 : 18} className="text-cosmos-300" />
          <div>
            <h2 className={`font-semibold text-white/90 ${compact ? 'text-xs' : 'text-sm'}`}>
              {scenePlan?.world_name || worldSettings?.name || (compact ? '3D Preview' : 'World Workspace')}
            </h2>
            <p className="text-[10px] text-white/30">
              {scenePlan ? `${assetCount} assets · ${moodName}` : (generating ? 'Generating…' : 'Three.js renderer')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {scenePlan && (
            <>
              <button
                onClick={handleGenerateDreamVideo}
                disabled={isGeneratingDreamVideo || !dreamVideoStatus?.generate_supported}
                className="btn-ghost p-1.5 disabled:opacity-40"
                title={dreamVideoStatus?.generate_supported ? 'Generate dream video with Wan' : 'Wan GPU worker unavailable'}
              >
                {isGeneratingDreamVideo ? <RotateCcw size={14} className="animate-spin" /> : <Play size={14} />}
              </button>
              {!compact && (
                <>
                  <button
                    onClick={() => handleVariation('surreal')}
                    disabled={generating}
                    className="btn-ghost p-1.5 disabled:opacity-40"
                    title="Make the scene more surreal"
                  >
                    <Wand2 size={14} />
                  </button>
                  <button
                    onClick={() => handleVariation('faithful')}
                    disabled={generating}
                    className="btn-ghost p-1.5 disabled:opacity-40"
                    title="Focus more closely on the dream"
                  >
                    <Target size={14} />
                  </button>
                  <button
                    onClick={() => handleVariation('layout')}
                    disabled={generating}
                    className="btn-ghost p-1.5 disabled:opacity-40"
                    title="Try a different layout"
                  >
                    <Shuffle size={14} />
                  </button>
                </>
              )}
              <button onClick={handleRefresh} className="btn-ghost p-1.5" title="Reload latest scene">
                <RotateCcw size={14} />
              </button>
              <button
                onClick={() => setShowInfo(!showInfo)}
                className={`btn-ghost p-1.5 ${showInfo ? 'text-cosmos-300' : ''}`}
                title="Scene info"
              >
                <Info size={14} />
              </button>
              <button onClick={handleExport} className="btn-ghost p-1.5" title="Export JSON">
                <Download size={14} />
              </button>
              {!compact && (
                <>
                  <button
                    onClick={handleSaveFavorite}
                    className={`btn-ghost p-1.5 ${isFavorite ? 'text-amber-300' : ''}`}
                    title={isFavorite ? 'Saved to favorites' : 'Save scene to favorites'}
                    aria-label="Save scene to favorites"
                  >
                    <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
                  </button>
                  {favorites.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={handleRestoreFavorite}
                      className="max-w-32 rounded-md border border-white/10 bg-void-900 px-2 py-1 text-[10px] text-white/70"
                      aria-label="Restore a saved scene"
                    >
                      <option value="" disabled>Saved scenes</option>
                      {favorites.map((favorite) => (
                        <option key={favorite.id} value={favorite.id}>{favorite.name}</option>
                      ))}
                    </select>
                  )}
                  <button onClick={handleReset} className="btn-ghost p-1.5" title="Reset">
                    <Zap size={14} />
                  </button>
                </>
              )}
            </>
          )}
          {!scenePlan && !generating && !compact && (
            <button onClick={handleGenerate} className="btn-primary flex items-center gap-2 text-xs py-1.5 px-3">
            <Zap size={14} /> Generate
            </button>
          )}
        </div>
      </div>

      {/* Main viewport */}
      <div className="flex-1 relative overflow-hidden">
        {(favoriteError || generationError) && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 rounded-lg border border-rose-400/20 bg-rose-950/80 px-3 py-2 text-xs text-rose-200">
            {favoriteError || generationError}
          </div>
        )}
        {generating && !scenePlan ? (
          /* ─── Generation progress ─── */
          <div className="absolute inset-0 bg-void-950 stars-bg flex items-center justify-center">
            {particles.map((p) => (
              <div
                key={p.id}
                className="absolute rounded-full bg-white"
                style={{
                  left: `${p.x}%`, top: `${p.y}%`,
                  width: `${p.size}px`, height: `${p.size}px`,
                  opacity: p.opacity,
                  animation: `pulse ${p.duration}s ease-in-out infinite`,
                }}
              />
            ))}
            <div className="text-center animate-fadeIn z-10">
              <div className="relative w-20 h-20 mx-auto mb-5">
                <div className="absolute inset-0 rounded-2xl bg-cosmos-gradient opacity-20 animate-pulse" />
                <div className="absolute inset-0 rounded-2xl flex items-center justify-center">
                  <Cpu size={32} className="text-cosmos-300 animate-spin" style={{ animationDuration: '3s' }} />
                </div>
                <div className="absolute -inset-2 rounded-3xl border border-cosmos-500/30 animate-ping opacity-30" />
              </div>
              <h3 className="font-display text-lg font-semibold gradient-text mb-2">
                Building your world…
              </h3>
              <p className="text-xs text-white/40 mb-3">
                Selecting assets · Arranging layout · Setting mood
              </p>
              <div className="flex items-center gap-3 justify-center text-[10px] text-white/25">
                <span className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-cosmos-400 animate-pulse" /> Stage 1
                </span>
                <span className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-aurora-400 animate-pulse" style={{ animationDelay: '0.5s' }} /> Stage 2
                </span>
                <span className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-nebula-400 animate-pulse" style={{ animationDelay: '1s' }} /> Stage 3
                </span>
              </div>
            </div>
          </div>

        ) : scenePlan ? (
          /* ─── 3D Scene Rendered ─── */
          <div className="absolute inset-0">
            <WorldRenderer scenePlan={scenePlan} catalogue={catalogue} />

            {/* Scene info overlay */}
            {showInfo && (
              <div className="absolute top-4 right-4 w-64 glass-strong rounded-xl p-3 space-y-2.5 animate-slideRight z-20 overflow-y-auto max-h-[calc(100%-2rem)]">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-cosmos-200">Scene Plan</h4>
                  <button onClick={() => setShowInfo(false)} className="btn-ghost p-1 text-white/30">
                    <X size={12} />
                  </button>
                </div>

                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-2 text-white/40">
                    <span>Planner</span>
                    <span className="text-right text-white/60">
                      {scenePlan._meta?.mode === 'huggingface'
                        ? `Hugging Face · ${scenePlan._meta.model}`
                        : scenePlan._meta?.mode || 'Procedural'}
                    </span>
                  </div>
                  <div className="flex justify-between text-white/40">
                    <span>Room</span>
                    <span className="text-white/60">{scenePlan.room?.width}×{scenePlan.room?.depth}×{scenePlan.room?.height}m</span>
                  </div>
                  <div className="flex justify-between text-white/40">
                    <span>Mood</span>
                    <span className="text-white/60 capitalize">{moodName}</span>
                  </div>
                  <div className="flex justify-between text-white/40">
                    <span>Assets</span>
                    <span className="text-white/60">{assetCount}</span>
                  </div>
                </div>

                <div className="border-t border-white/[0.06] pt-2">
                  <p className="text-[10px] text-white/30 mb-1.5 uppercase tracking-widest">Placed Assets</p>
                  <div className="space-y-1">
                    {scenePlan.placed_assets?.map((a) => (
                      <div key={a.instance_id} className="flex items-center gap-2 text-[10px] text-white/40">
                        <div className="w-1.5 h-1.5 rounded-full bg-cosmos-500/50 flex-shrink-0" />
                        <span className="truncate flex-1">{a.instance_id}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-white/[0.06] pt-2">
                  <p className="text-[10px] text-white/30 mb-1.5 uppercase tracking-widest">Lighting</p>
                  <div className="space-y-1 text-[10px] text-white/40">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded" style={{ background: scenePlan.lighting?.ambient?.color || '#fff' }} />
                      Ambient: {(scenePlan.lighting?.ambient?.intensity ?? 0).toFixed(2)}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded" style={{ background: scenePlan.lighting?.directional?.color || '#fff' }} />
                      Dir: {(scenePlan.lighting?.directional?.intensity ?? 0).toFixed(2)}
                    </div>
                    {scenePlan.lighting?.point_lights?.map((pl, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded" style={{ background: pl.color || '#fff' }} />
                        Pt #{i + 1}: {pl.intensity?.toFixed(2)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom hint */}
            <div className="absolute bottom-3 left-3 glass rounded-lg px-3 py-2 text-[10px] text-white/30 z-20">
              Drag to orbit · Scroll to zoom · Right-click to pan
            </div>

            {dreamVideoUrl && (
              <div className="absolute right-4 bottom-4 w-[min(420px,45%)] rounded-xl overflow-hidden glass-strong border border-cosmos-400/20 z-30">
                <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.06]">
                  <span className="text-[10px] font-semibold text-cosmos-200">Wan Dream Video</span>
                  <button onClick={() => setDreamVideoUrl('')} className="btn-ghost p-1" title="Close video">
                    <X size={12} />
                  </button>
                </div>
                <video
                  src={dreamVideoUrl}
                  controls
                  autoPlay
                  loop
                  className="w-full max-h-[240px] bg-black"
                />
              </div>
            )}

            {/* Generating overlay (when updating scene while one is already shown) */}
            {generating && (
              <div className="absolute inset-0 bg-void-950/60 backdrop-blur-sm flex items-center justify-center z-30 transition-all duration-300">
                <div className="text-center">
                  <Cpu size={28} className="text-cosmos-300 animate-spin mx-auto mb-3" style={{ animationDuration: '2.5s' }} />
                  <p className="text-xs text-cosmos-200 font-medium">Regenerating scene…</p>
                </div>
              </div>
            )}
          </div>

        ) : (
          /* ─── Empty state ─── */
          <div className="absolute inset-0 bg-void-950 stars-bg flex items-center justify-center">
            {particles.map((p) => (
              <div
                key={p.id}
                className="absolute rounded-full bg-white"
                style={{
                  left: `${p.x}%`, top: `${p.y}%`,
                  width: `${p.size}px`, height: `${p.size}px`,
                  opacity: p.opacity,
                  animation: `pulse ${p.duration}s ease-in-out infinite`,
                }}
              />
            ))}

            {/* Ambient rings */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-96 h-96 rounded-full border border-cosmos-500/10 animate-pulse-slow" />
              <div className="absolute w-64 h-64 rounded-full border border-aurora-500/10 animate-pulse-slow" style={{ animationDelay: '1s' }} />
              <div className="absolute w-32 h-32 rounded-full border border-nebula-500/10 animate-pulse-slow" style={{ animationDelay: '2s' }} />
            </div>

            <div className="text-center z-10 px-6">
              <div className="relative w-24 h-24 mx-auto mb-5">
                <div className="absolute inset-0 rounded-full border border-white/[0.06]" />
                <div className="absolute inset-4 rounded-full border border-white/[0.04]" />
                <div className="absolute inset-8 rounded-full flex items-center justify-center">
                  <Globe size={24} className="text-white/15" />
                </div>
              </div>
              <h3 className="font-display text-lg font-semibold text-white/50 mb-2">
                {compact ? 'Describe a dream to render it' : 'Your world will appear here'}
              </h3>
              <p className="text-sm text-white/25 mb-6 max-w-xs mx-auto leading-relaxed">
                {compact
                  ? 'Type a dream in the chat and your 3D scene will appear here automatically.'
                  : 'Chat with the AI to describe your world, then it will be rendered in 3D.'}
              </p>
              {!compact && (
                <button
                  onClick={handleGenerate}
                  className="btn-primary inline-flex items-center gap-2"
                >
                  <Zap size={16} />
                  Generate a world
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom status bar */}
      {!compact && (
        <div className="flex items-center justify-between px-6 py-2.5 border-t border-white/[0.06] glass-strong flex-shrink-0 z-10">
          <div className="flex items-center gap-4 text-[10px] text-white/25">
            <span className="flex items-center gap-1.5">
              <div className={`w-1.5 h-1.5 rounded-full ${scenePlan ? 'bg-emerald-400' : 'bg-white/15'}`} />
              Three.js: <span className={scenePlan ? 'text-emerald-400/80 ml-1' : 'text-amber-400/60 ml-1'}>
                {scenePlan ? 'Active' : 'Idle'}
              </span>
            </span>
            <span>Assets: <span className="text-white/35">{scenePlan ? `${assetCount} loaded` : 'None'}</span></span>
            {scenePlan && (
              <span>Mood: <span className="text-white/35 capitalize">{moodName}</span></span>
            )}
          </div>
          <div className="flex items-center gap-2 text-[10px] text-white/25">
            <Play size={10} />
            <span>{scenePlan ? 'Interactive — drag to orbit' : 'Generate a scene to begin'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
