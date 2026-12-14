"use client";

export type FaceComparisonOutcome = "strong_match" | "manual_review" | "retry" | "unavailable";

export type FaceComparisonResult = {
  outcome: FaceComparisonOutcome;
  similarity: number | null;
  frameSimilarities: number[];
  documentFaceDetected: boolean;
  videoFramesWithFace: number;
  antiSpoofScore: number | null;
  livenessScore: number | null;
};

declare global {
  interface Window {
    Human?: { Human?: new (config?: Record<string, unknown>) => any };
  }
}

let humanPromise: Promise<any> | null = null;

function loadHumanBrowserBundle(): Promise<void> {
  if (window.Human?.Human) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-kelo-human="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Chargement du moteur biométrique impossible.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.6/dist/human.js";
    script.async = true;
    script.dataset.keloHuman = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Chargement du moteur biométrique impossible."));
    document.head.appendChild(script);
  });
}

async function getHuman() {
  if (!humanPromise) {
    humanPromise = (async () => {
      await loadHumanBrowserBundle();
      const Human = window.Human?.Human;
      if (!Human) throw new Error("Moteur biométrique navigateur indisponible.");
      const human = new Human({
        backend: "webgl",
        modelBasePath: "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.6/models/",
        cacheModels: true,
        face: {
          enabled: true,
          detector: { rotation: true, return: false, maxDetected: 1 },
          mesh: { enabled: true },
          description: { enabled: true },
          iris: { enabled: false },
          emotion: { enabled: false },
          antispoof: { enabled: true },
          liveness: { enabled: true },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        gesture: { enabled: false },
      });
      await human.load();
      await human.warmup();
      return human;
    })();
  }
  return humanPromise;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire l’image du document."));
    };
    image.src = url;
  });
}

function loadVideo(blob: Blob): Promise<{ element: HTMLVideoElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadedmetadata = () => resolve({ element: video, url });
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de relire la vidéo de présence."));
    };
    video.src = url;
  });
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Impossible d’analyser une image de la vidéo."));
    };
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = Math.min(Math.max(time, 0), Math.max(0, video.duration - 0.05));
  });
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export async function compareDocumentFaceToVideo(documentFile: File, videoBlob: Blob): Promise<FaceComparisonResult> {
  try {
    const human = await getHuman();
    const image = await loadImage(documentFile);
    const documentResult = await human.detect(image);
    const documentFace = documentResult.face?.[0];
    const documentEmbedding = documentFace?.embedding;

    if (!documentEmbedding?.length) {
      return { outcome: "manual_review", similarity: null, frameSimilarities: [], documentFaceDetected: false, videoFramesWithFace: 0, antiSpoofScore: null, livenessScore: null };
    }

    const { element: video, url } = await loadVideo(videoBlob);
    const similarities: number[] = [];
    const realScores: number[] = [];
    const liveScores: number[] = [];
    let framesWithFace = 0;

    try {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
      for (const fraction of [0.2, 0.4, 0.6, 0.8]) {
        await seek(video, duration * fraction);
        const result = await human.detect(video);
        const face = result.face?.[0];
        if (!face?.embedding?.length) continue;
        framesWithFace += 1;
        const match = human.match.find(face.embedding, [documentEmbedding]);
        if (Number.isFinite(match?.similarity)) similarities.push(Number(match.similarity));
        if (Number.isFinite(face.real)) realScores.push(Number(face.real));
        if (Number.isFinite(face.live)) liveScores.push(Number(face.live));
      }
    } finally {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
    }

    if (similarities.length < 2) {
      return {
        outcome: "manual_review",
        similarity: similarities.length ? similarities[0] : null,
        frameSimilarities: similarities,
        documentFaceDetected: true,
        videoFramesWithFace: framesWithFace,
        antiSpoofScore: realScores.length ? median(realScores) : null,
        livenessScore: liveScores.length ? median(liveScores) : null,
      };
    }

    const similarity = median(similarities);
    const antiSpoofScore = realScores.length ? median(realScores) : null;
    const livenessScore = liveScores.length ? median(liveScores) : null;
    const antiSpoofOk = antiSpoofScore === null || antiSpoofScore >= 0.6;
    const livenessOk = livenessScore === null || livenessScore >= 0.6;

    let outcome: FaceComparisonOutcome;
    if (similarity >= 0.68 && antiSpoofOk && livenessOk && framesWithFace >= 3) outcome = "strong_match";
    else if (similarity < 0.5) outcome = "retry";
    else outcome = "manual_review";

    return { outcome, similarity, frameSimilarities: similarities, documentFaceDetected: true, videoFramesWithFace: framesWithFace, antiSpoofScore, livenessScore };
  } catch (error) {
    console.error("[face-comparison]", error);
    return { outcome: "unavailable", similarity: null, frameSimilarities: [], documentFaceDetected: false, videoFramesWithFace: 0, antiSpoofScore: null, livenessScore: null };
  }
}
