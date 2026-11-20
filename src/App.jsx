import React, { useState, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import ChatPanel from './components/ChatPanel';
import WorldWorkspace from './components/WorldWorkspace';
import WorldSettings from './components/WorldSettings';

const DEFAULT_WORLD_SETTINGS = {
  name: '',
  environment: '',
  mood: '',
  atmosphere: '',
  description: '',
};

export default function App() {
  const [activeTab, setActiveTab] = useState('chat');
  const [worldSettings, setWorldSettings] = useState(DEFAULT_WORLD_SETTINGS);
  const [chatKey, setChatKey] = useState(0);

  // Shared scene plan state — ChatPanel writes, WorldWorkspace reads
  const [scenePlan, setScenePlan] = useState(null);
  const [isGeneratingScene, setIsGeneratingScene] = useState(false);

  // When true, show the split-view (chat + 3D side-by-side)
  const [splitView, setSplitView] = useState(false);

  const handleNewChat = () => {
    setChatKey((k) => k + 1);
    setActiveTab('chat');
    setWorldSettings(DEFAULT_WORLD_SETTINGS);
    setScenePlan(null);
    setSplitView(false);
  };

  const handleWorldNameUpdate = (name) => {
    setWorldSettings((prev) => ({ ...prev, name: prev.name || name }));
  };

  // Callback from ChatPanel when a scene is generated
  const handleSceneGenerated = useCallback((plan) => {
    setScenePlan(plan);
    setSplitView(true); // auto-open split view
  }, []);

  const handleSceneGenerating = useCallback((generating) => {
    setIsGeneratingScene(generating);
    if (generating) setSplitView(true); // show the workspace pane immediately
  }, []);

  return (
    <div className="flex h-screen bg-void-950 overflow-hidden font-sans">
      {/* Ambient background gradients */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute top-0 left-64 w-96 h-96 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(124,58,237,0.06) 0%, transparent 70%)' }} />
        <div className="absolute bottom-0 right-0 w-80 h-80 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(6,182,212,0.04) 0%, transparent 70%)' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] rounded-full"
          style={{ background: 'radial-gradient(ellipse, rgba(236,72,153,0.025) 0%, transparent 70%)' }} />
      </div>

      {/* Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          // If switching away from chat, close split view
          if (tab !== 'chat') setSplitView(false);
        }}
        currentChatTitle={worldSettings.name || null}
        onNewChat={handleNewChat}
      />

      {/* Main panel */}
      <main className="flex-1 flex overflow-hidden relative z-10">
        {activeTab === 'chat' && (
          <>
            {/* Chat always shown when activeTab is chat */}
            <div className={`flex flex-col overflow-hidden transition-all duration-500 ease-out ${splitView ? 'w-[45%] min-w-[360px]' : 'flex-1'}`}>
              <ChatPanel
                key={chatKey}
                worldSettings={worldSettings}
                onWorldNameUpdate={handleWorldNameUpdate}
                onOpenWorkspace={() => setActiveTab('workspace')}
                onSceneGenerated={handleSceneGenerated}
                onSceneGenerating={handleSceneGenerating}
              />
            </div>

            {/* 3D World side-panel (slides in when a scene is generated) */}
            <div
              className={`flex flex-col overflow-hidden border-l border-white/[0.06] transition-all duration-500 ease-out ${
                splitView ? 'flex-1 opacity-100' : 'w-0 opacity-0'
              }`}
            >
              {splitView && (
                <WorldWorkspace
                  worldSettings={worldSettings}
                  externalScenePlan={scenePlan}
                  isExternalGenerating={isGeneratingScene}
                  onScenePlanChange={setScenePlan}
                  compact
                />
              )}
            </div>
          </>
        )}

        {activeTab === 'workspace' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <WorldWorkspace
              worldSettings={worldSettings}
              externalScenePlan={scenePlan}
              isExternalGenerating={isGeneratingScene}
              onScenePlanChange={setScenePlan}
            />
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <WorldSettings
              settings={worldSettings}
              onChange={setWorldSettings}
            />
          </div>
        )}
      </main>
    </div>
  );
}
