import { YoutubeInput } from "./components/YoutubeInput";
import { RecentCosts } from "./components/RunCosts";
import { useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { FileUpload } from "./components/FileUpload";
import { TranscriptionView } from "./components/TranscriptionView";
import type { Id } from "../convex/_generated/dataModel";

function App() {
  const [youtube, setYoutube] = useState(false);
  const [currentTranscriptionId, setCurrentTranscriptionId] =
    useState<Id<"transcriptions"> | null>(null);

  const handleUploadComplete = (transcriptionId: string) => {
    setCurrentTranscriptionId(transcriptionId as Id<"transcriptions">);
  };

  const handleBack = () => {
    setCurrentTranscriptionId(null);
  };

  return (
    <div className="flex h-screen bg-bg">
      <Sidebar
        currentId={currentTranscriptionId}
        onSelect={setCurrentTranscriptionId}
        onNew={handleBack}
      />

      <main className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl mx-auto">
          {currentTranscriptionId ? (
            <TranscriptionView
              key={currentTranscriptionId}
              transcriptionId={currentTranscriptionId}
              onBack={handleBack}
            />
          ) : (
            <div className="space-y-10">
              <div>
                <h2 className="text-3xl font-semibold text-text mb-4">
                  Nova transcrição
                </h2>
                <div className="flex gap-2 rounded-xl p-1 bg-surface border border-border w-fit">
                  {["Enviar arquivo", "YouTube"].map((label, i) => (
                    <button key={label} aria-pressed={youtube === Boolean(i)}
                      onClick={() => setYoutube(Boolean(i))}
                      className="cursor-pointer rounded-lg px-5 py-2 text-sm text-zinc-400 aria-pressed:text-accent aria-pressed:bg-accent-dim">
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {youtube ? <YoutubeInput onComplete={handleUploadComplete} /> : <FileUpload onUploadComplete={handleUploadComplete} />}
              <RecentCosts onSelect={setCurrentTranscriptionId} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
