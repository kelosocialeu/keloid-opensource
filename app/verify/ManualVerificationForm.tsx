"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const LIVE_CHALLENGES = [
  ["⬅️", "Tournez lentement la tête vers la gauche"],
  ["➡️", "Tournez lentement la tête vers la droite"],
  ["⬆️", "Regardez vers le haut"],
  ["⬇️", "Regardez vers le bas"],
  ["👁️", "Clignez deux fois des yeux"],
  ["🙂", "Souriez en regardant la caméra"],
] as const;

const RECORDING_SECONDS = 15;
const CHALLENGE_INTERVAL_MS = 3_000;

type VerificationMethod = "personal_video" | "identity_card_video";

function shuffledChallenges() {
  return [...LIVE_CHALLENGES].sort(() => Math.random() - 0.5).slice(0, 5);
}

function normalizeVideoMimeType(value: string): "video/mp4" | "video/webm" {
  return value.toLowerCase().includes("mp4") ? "video/mp4" : "video/webm";
}

function getRecorderOptions(): MediaRecorderOptions | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return undefined;
  const candidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=h264,aac",
    "video/mp4",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const mimeType = candidates.find((candidate) => {
    try { return MediaRecorder.isTypeSupported(candidate); } catch { return false; }
  });
  return mimeType ? { mimeType, videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 64_000 } : undefined;
}

async function requestCamera(): Promise<MediaStream> {
  const video = {
    facingMode: "user" as const,
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30, max: 30 },
  };
  try {
    return await navigator.mediaDevices.getUserMedia({
      video,
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch {
    return navigator.mediaDevices.getUserMedia({ video, audio: false });
  }
}

export default function ManualVerificationForm({ method }: { method: VerificationMethod }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(RECORDING_SECONDS);
  const [challengeIndex, setChallengeIndex] = useState(0);

  const challenges = useMemo(() => shuffledChallenges(), []);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timersRef = useRef<number[]>([]);
  const currentChallenge = challenges[Math.min(challengeIndex, challenges.length - 1)];

  function clearTimers() {
    timersRef.current.forEach((timer) => {
      window.clearTimeout(timer);
      window.clearInterval(timer);
    });
    timersRef.current = [];
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraReady(false);
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function releasePreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  }

  async function startCamera() {
    setCameraError("");
    setMessage("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("La caméra n’est pas prise en charge par cet appareil ou ce navigateur.");
      return;
    }
    try {
      stopCamera();
      releasePreview();
      setRecordedBlob(null);
      const stream = await requestCamera();
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        videoRef.current.playsInline = true;
        await videoRef.current.play();
      }
      setCameraReady(true);
    } catch (error) {
      console.error(error);
      setCameraError("Impossible d’accéder à la caméra. Vérifiez son autorisation dans les réglages.");
    }
  }

  function stopRecording() {
    clearTimers();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.requestData(); } catch {}
      recorder.stop();
    }
    setRecording(false);
  }

  function startRecording() {
    setCameraError("");
    setMessage("");
    const stream = streamRef.current;
    if (!stream) {
      setCameraError("Activez d’abord la caméra.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setCameraError("L’enregistrement vidéo n’est pas pris en charge sur cet appareil.");
      return;
    }

    try {
      let recorder: MediaRecorder;
      const options = getRecorderOptions();
      try { recorder = options ? new MediaRecorder(stream, options) : new MediaRecorder(stream); }
      catch { recorder = new MediaRecorder(stream); }

      chunksRef.current = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data?.size > 0) chunksRef.current.push(event.data); };
      recorder.onerror = () => {
        setCameraError("Une erreur est survenue pendant l’enregistrement. Recommencez la vidéo.");
        setRecording(false);
        clearTimers();
      };
      recorder.onstop = () => {
        const mimeType = normalizeVideoMimeType(recorder.mimeType || chunksRef.current[0]?.type || "video/webm");
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (!blob.size) {
          setCameraError("La vidéo enregistrée est vide. Recommencez.");
          return;
        }
        releasePreview();
        setRecordedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        stopCamera();
      };

      setChallengeIndex(0);
      setSecondsLeft(RECORDING_SECONDS);
      setRecordedBlob(null);
      setRecording(true);
      recorder.start();
      const startedAt = Date.now();
      timersRef.current.push(
        window.setInterval(() => {
          const elapsed = Math.floor((Date.now() - startedAt) / 1000);
          setSecondsLeft(Math.max(0, RECORDING_SECONDS - elapsed));
        }, 250),
        window.setInterval(() => {
          setChallengeIndex((previous) => Math.min(previous + 1, challenges.length - 1));
        }, CHALLENGE_INTERVAL_MS),
        window.setTimeout(stopRecording, RECORDING_SECONDS * 1000),
      );
    } catch (error) {
      console.error(error);
      setCameraError("Impossible de démarrer l’enregistrement. Fermez les autres applications utilisant la caméra et réessayez.");
    }
  }

  async function restartRecording() {
    clearTimers();
    setRecordedBlob(null);
    releasePreview();
    await startCamera();
  }

  useEffect(() => {
    return () => {
      clearTimers();
      stopCamera();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!recordedBlob) {
      setMessage("Enregistrez votre vidéo avant d’envoyer la demande.");
      return;
    }

    setLoading(true);
    const form = new FormData(event.currentTarget);
    const mimeType = normalizeVideoMimeType(recordedBlob.type);
    const extension = mimeType === "video/mp4" ? "mp4" : "webm";
    const challengeText = challenges.map((challenge, index) => `${index + 1}. ${challenge[1]}`).join(" | ");
    form.set("method", method);
    form.set("livenessChallenge", challengeText);
    form.set("livenessVideo", new File([recordedBlob], `kelo-id-liveness-${Date.now()}.${extension}`, { type: mimeType }));

    try {
      const response = await fetch("/api/verification/submit", { method: "POST", body: form });
      const data = await response.json();
      setMessage(data.error || "Votre demande a été envoyée.");
      if (response.ok) window.setTimeout(() => { window.location.href = data.status === "pending" ? "/verify/pending" : "/"; }, 600);
    } catch (error) {
      console.error(error);
      setMessage("Impossible d’envoyer la demande pour le moment.");
    } finally {
      setLoading(false);
    }
  }

  const cardMethod = method === "identity_card_video";

  return (
    <main className="content grid">
      <section className="hero">
        <h1>{cardMethod ? "Carte d’identité + vidéo" : "Informations personnelles + vidéo"}</h1>
        <p>{cardMethod ? "Envoyez le recto et le verso de votre document puis réalisez la vidéo de présence." : "Saisissez vos informations puis réalisez une courte vidéo de présence."}</p>
      </section>

      <form className="card grid" onSubmit={handleSubmit} encType="multipart/form-data">
        {!cardMethod && (
          <>
            <div className="field"><label htmlFor="firstName">Prénom</label><input id="firstName" name="firstName" autoComplete="given-name" required /></div>
            <div className="field"><label htmlFor="lastName">Nom</label><input id="lastName" name="lastName" autoComplete="family-name" required /></div>
          </>
        )}
        <div className="field"><label htmlFor="birthDate">Date de naissance</label><input id="birthDate" name="birthDate" type="date" required /></div>
        <div className="field"><label htmlFor="nationality">Nationalité</label><input id="nationality" name="nationality" required /></div>

        {cardMethod && (
          <>
            <div className="field"><label htmlFor="idFront">Carte d’identité — recto</label><input id="idFront" name="idFront" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required /></div>
            <div className="field"><label htmlFor="idBack">Carte d’identité — verso</label><input id="idBack" name="idBack" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required /></div>
          </>
        )}

        <section className="grid">
          <div><h2>Vidéo de présence</h2><p className="muted">Gardez votre visage visible et suivez les consignes qui apparaissent à l’écran.</p></div>
          {!previewUrl && (
            <div className="video-box" style={{ position: "relative" }}>
              <video ref={videoRef} autoPlay playsInline muted style={{ transform: "scaleX(-1)" }} />
              {recording && currentChallenge && (
                <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", padding: 20, color: "white", textAlign: "center", background: "linear-gradient(to bottom,rgba(0,0,0,.6),transparent 38%,transparent 62%,rgba(0,0,0,.6))" }}>
                  <div style={{ width: "100%", display: "flex", justifyContent: "space-between", fontWeight: 900 }}><span>● ENREGISTREMENT</span><span>{secondsLeft}s</span></div>
                  <div><div style={{ fontSize: "4rem", lineHeight: 1 }}>{currentChallenge[0]}</div><div style={{ marginTop: 12, padding: "10px 14px", borderRadius: 16, background: "rgba(0,0,0,.7)", fontWeight: 900 }}>{currentChallenge[1]}</div></div>
                  <span>Suivez la consigne affichée</span>
                </div>
              )}
            </div>
          )}
          {previewUrl && <div className="video-box"><video src={previewUrl} controls playsInline /></div>}
          {cameraError && <p className="error">{cameraError}</p>}
          {!cameraReady && !recordedBlob && <button type="button" className="btn secondary full" onClick={startCamera}>Activer la caméra</button>}
          {cameraReady && !recording && <button type="button" className="btn primary full" onClick={startRecording}>Commencer l’enregistrement</button>}
          {recording && <button type="button" className="btn danger full" onClick={stopRecording}>Arrêter maintenant</button>}
          {recordedBlob && <div className="actions"><button type="button" className="btn secondary" onClick={restartRecording}>Recommencer la vidéo</button><span className="success">Vidéo prête à être envoyée.</span></div>}
        </section>

        <label className="muted"><input type="checkbox" name="consent" value="yes" required /> J’accepte que ces données soient utilisées uniquement pour l’examen de ma demande.</label>
        {message && <p className={message.includes("envoyée") ? "success" : "error"}>{message}</p>}
        <button className="btn primary full" type="submit" disabled={loading || recording || !recordedBlob}>{loading ? "Envoi sécurisé..." : "Envoyer la demande"}</button>
        <a className="btn secondary full" href="/verify">Choisir une autre méthode</a>
      </form>
    </main>
  );
}
