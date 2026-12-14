"use client";

import { useMemo, useRef, useState } from "react";
import { isAtLeastAge, maximumBirthDateForAge } from "@/lib/age";
import { compareDocumentFaceToVideo, type FaceComparisonResult } from "@/lib/face-comparison";

const CHALLENGES = [
  "Tournez la tête vers la gauche",
  "Tournez la tête vers la droite",
  "Clignez des yeux",
  "Souriez en regardant la caméra",
] as const;

type Challenge = (typeof CHALLENGES)[number];

type AutomaticEvidence = {
  ocrCompleted: boolean;
  ocrNameMatch: boolean;
  ocrBirthDateMatch: boolean;
  faceDetected: boolean;
  livenessPassed: boolean;
  passedChallenges: string[];
  faceComparison?: FaceComparisonResult;
};

function normalize(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function birthDateCandidates(value: string) {
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return [];
  return [`${year}${month}${day}`, `${day}${month}${year}`, `${day}${month}${year.slice(-2)}`];
}

function scoreByName(categories: any[] | undefined, names: string[]) {
  if (!categories) return 0;
  let score = 0;
  for (const category of categories) {
    const name = String(category.categoryName || category.displayName || "");
    if (names.includes(name)) score = Math.max(score, Number(category.score || 0));
  }
  return score;
}

export default function AutomaticVerificationForm() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const faceLandmarkerRef = useRef<any>(null);
  const animationRef = useRef<number | null>(null);
  const passedRef = useRef<Set<string>>(new Set());
  const faceSeenRef = useRef(false);

  const [recording, setRecording] = useState(false);
  const [recorded, setRecorded] = useState<Blob | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [birthDate, setBirthDate] = useState("");
  const [ocrStatus, setOcrStatus] = useState("Document non analysé.");
  const [livenessStatus, setLivenessStatus] = useState("Vidéo non analysée.");
  const [faceMatchStatus, setFaceMatchStatus] = useState("Visage du document non comparé.");
  const [evidence, setEvidence] = useState<AutomaticEvidence>({
    ocrCompleted: false,
    ocrNameMatch: false,
    ocrBirthDateMatch: false,
    faceDetected: false,
    livenessPassed: false,
    passedChallenges: [],
  });

  const maxBirthDate = useMemo(() => maximumBirthDateForAge(18), []);

  async function ensureFaceLandmarker() {
    if (faceLandmarkerRef.current) return faceLandmarkerRef.current;
    const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm");
    faceLandmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task" },
      runningMode: "VIDEO",
      outputFaceBlendshapes: true,
      numFaces: 1,
    });
    return faceLandmarkerRef.current;
  }

  async function startCamera() {
    setMessage("");
    try {
      await ensureFaceLandmarker();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (error) {
      console.error(error);
      setMessage("Impossible d’accéder à la caméra ou au moteur de détection du visage.");
    }
  }

  function challengeSatisfied(challenge: Challenge, result: any) {
    const landmarks = result?.faceLandmarks?.[0];
    if (!landmarks?.length) return false;
    faceSeenRef.current = true;
    const nose = landmarks[1];
    const categories = result?.faceBlendshapes?.[0]?.categories as any[] | undefined;
    if (challenge === "Tournez la tête vers la gauche") return Number(nose?.x) < 0.43;
    if (challenge === "Tournez la tête vers la droite") return Number(nose?.x) > 0.57;
    if (challenge === "Clignez des yeux") return scoreByName(categories, ["eyeBlinkLeft"]) > 0.5 && scoreByName(categories, ["eyeBlinkRight"]) > 0.5;
    if (challenge === "Souriez en regardant la caméra") return Math.max(scoreByName(categories, ["mouthSmileLeft"]), scoreByName(categories, ["mouthSmileRight"])) > 0.45;
    return false;
  }

  function startLivenessLoop(challenges: readonly Challenge[]) {
    const loop = async () => {
      if (!recording || !videoRef.current || !faceLandmarkerRef.current) return;
      try {
        const result = faceLandmarkerRef.current.detectForVideo(videoRef.current, performance.now());
        const challenge = challenges[Math.min(challengeIndex, challenges.length - 1)];
        if (challenge && challengeSatisfied(challenge, result)) {
          passedRef.current.add(challenge);
          setLivenessStatus(`${passedRef.current.size}/${challenges.length} contrôles de présence réussis.`);
        }
      } catch (error) {
        console.error("Analyse liveness :", error);
      }
      animationRef.current = requestAnimationFrame(loop);
    };
    animationRef.current = requestAnimationFrame(loop);
  }

  function startRecording() {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === "undefined") {
      setMessage("Activez d’abord la caméra.");
      return;
    }
    passedRef.current = new Set();
    faceSeenRef.current = false;
    setLivenessStatus("Analyse du visage en cours…");
    setFaceMatchStatus("La comparaison sera effectuée après l’enregistrement.");
    chunksRef.current = [];
    setChallengeIndex(0);
    const recorder = new MediaRecorder(stream);
    recorderRef.current = recorder;
    recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
    recorder.onstop = () => {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" });
      setRecorded(blob);
      setRecording(false);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      const passed = Array.from(passedRef.current);
      const livenessPassed = faceSeenRef.current && passed.length >= 3;
      setEvidence((current) => ({ ...current, faceDetected: faceSeenRef.current, livenessPassed, passedChallenges: passed }));
      setLivenessStatus(livenessPassed ? "Contrôle de présence réussi." : "Contrôle incomplet : le dossier sera orienté vers un examen humain.");
    };
    recorder.start();
    setRecording(true);
    startLivenessLoop(CHALLENGES);
    CHALLENGES.forEach((_, index) => window.setTimeout(() => setChallengeIndex(index), index * 3000));
    window.setTimeout(() => { if (recorder.state !== "inactive") recorder.stop(); }, CHALLENGES.length * 3000);
  }

  async function analyzeDocument(file: File, firstName: string, lastName: string, date: string) {
    setOcrStatus("Lecture automatique du document…");
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng+fra");
    try {
      const result = await worker.recognize(file);
      const normalized = normalize(result.data.text || "");
      const nameMatch = normalized.includes(normalize(firstName)) && normalized.includes(normalize(lastName));
      const birthMatch = birthDateCandidates(date).some((candidate) => normalized.includes(candidate));
      setEvidence((current) => ({ ...current, ocrCompleted: true, ocrNameMatch: nameMatch, ocrBirthDateMatch: birthMatch }));
      setOcrStatus(nameMatch && birthMatch ? "Document lu : nom et date de naissance cohérents." : "Document lu, mais certaines données n’ont pas pu être confirmées automatiquement.");
      return { nameMatch, birthMatch };
    } finally {
      await worker.terminate();
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const form = new FormData(event.currentTarget);
    const firstName = String(form.get("firstName") || "").trim();
    const lastName = String(form.get("lastName") || "").trim();
    const front = form.get("idFront");

    if (!isAtLeastAge(birthDate, 18)) {
      setMessage("Kelo ID et Kelo Social sont réservés aux personnes âgées de 18 ans ou plus.");
      return;
    }
    if (!recorded) {
      setMessage("Réalisez la vidéo de présence avant de continuer.");
      return;
    }
    if (!(front instanceof File) || !front.size) {
      setMessage("Ajoutez une photo du document avant de continuer.");
      return;
    }

    setLoading(true);
    try {
      const ocr = await analyzeDocument(front, firstName, lastName, birthDate);
      setFaceMatchStatus("Comparaison du visage du document avec plusieurs images de la vidéo…");
      const faceComparison = await compareDocumentFaceToVideo(front, recorded);
      if (faceComparison.outcome === "strong_match") setFaceMatchStatus("Correspondance visage-document forte.");
      else if (faceComparison.outcome === "retry") setFaceMatchStatus("La correspondance est trop faible : une nouvelle capture est recommandée.");
      else if (faceComparison.outcome === "manual_review") setFaceMatchStatus("Correspondance incertaine : contrôle humain demandé.");
      else setFaceMatchStatus("Comparaison automatique indisponible : contrôle humain demandé.");

      const combinedEvidence: AutomaticEvidence = {
        ...evidence,
        ocrCompleted: true,
        ocrNameMatch: ocr.nameMatch,
        ocrBirthDateMatch: ocr.birthMatch,
        faceComparison,
      };

      form.set("method", "automatic_document_video");
      form.set("birthDate", birthDate);
      form.set("livenessChallenge", CHALLENGES.join(" | "));
      form.set("automaticEvidence", JSON.stringify(combinedEvidence));
      form.set("livenessVideo", new File([recorded], `kelo-auto-liveness-${Date.now()}.webm`, { type: recorded.type || "video/webm" }));

      const response = await fetch("/api/verification/submit", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "La vérification automatique n’a pas pu démarrer.");
        return;
      }

      const strongPrecheck = ocr.nameMatch && ocr.birthMatch && combinedEvidence.livenessPassed && faceComparison.outcome === "strong_match";
      setMessage(data.status === "pending" ? "Votre dossier a été transmis. Vous allez accéder à la page de suivi." : strongPrecheck ? "Tous les précontrôles automatiques sont réussis, y compris la correspondance du visage." : "Vérification terminée.");
      window.setTimeout(() => { window.location.href = data.status === "pending" ? "/verify/pending" : "/"; }, 700);
    } catch (error) {
      console.error(error);
      setMessage("Impossible de terminer l’analyse automatique. Le dossier n’a pas été validé automatiquement.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="content grid">
      <section className="hero">
        <p className="eyebrow">Kelo ID automatique</p>
        <h1>Vérification automatique</h1>
        <p>Le document, la présence et la correspondance du visage sont analysés automatiquement. Vous devez avoir au moins 18 ans.</p>
      </section>
      <form className="card grid" onSubmit={submit} encType="multipart/form-data">
        <div className="field"><label htmlFor="firstName">Prénom</label><input id="firstName" name="firstName" required autoComplete="given-name" /></div>
        <div className="field"><label htmlFor="lastName">Nom</label><input id="lastName" name="lastName" required autoComplete="family-name" /></div>
        <div className="field"><label htmlFor="birthDate">Date de naissance</label><input id="birthDate" name="birthDate" type="date" value={birthDate} max={maxBirthDate} onChange={(e) => setBirthDate(e.target.value)} required /></div>
        <div className="field"><label htmlFor="nationality">Nationalité</label><input id="nationality" name="nationality" required /></div>
        <div className="field"><label htmlFor="idFront">Document — recto / page identité</label><input id="idFront" name="idFront" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required /></div>
        <div className="field"><label htmlFor="idBack">Document — verso</label><input id="idBack" name="idBack" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required /></div>
        <p className="muted">{ocrStatus}</p>
        <p className="muted">{faceMatchStatus}</p>
        <section className="grid">
          <h2>Contrôle de présence</h2>
          <p className="muted">Kelo ID vérifie qu’un visage est présent, que les mouvements demandés sont effectués et compare ensuite plusieurs images de la vidéo à la photo du document.</p>
          <div className="video-box" style={{ position: "relative" }}>
            <video ref={videoRef} autoPlay playsInline muted style={{ transform: "scaleX(-1)" }} />
            {recording && <div style={{ position: "absolute", left: 12, right: 12, bottom: 12, padding: 12, borderRadius: 14, background: "rgba(0,0,0,.72)", color: "white", textAlign: "center", fontWeight: 800 }}>{CHALLENGES[challengeIndex]}</div>}
          </div>
          <p className="muted">{livenessStatus}</p>
          {!recording && !recorded && <button type="button" className="btn secondary full" onClick={startCamera}>Activer la caméra</button>}
          {!recording && !recorded && <button type="button" className="btn primary full" onClick={startRecording}>Démarrer la vidéo</button>}
          {recorded && <p className="success">Vidéo de présence prête.</p>}
        </section>
        <label className="muted"><input type="checkbox" name="consent" value="yes" required /> J’accepte le traitement temporaire du document et de la vidéo pour la vérification Kelo ID.</label>
        {message && <p>{message}</p>}
        <button className="btn primary full" type="submit" disabled={loading || recording}>{loading ? "Analyse automatique…" : "Lancer la vérification automatique"}</button>
        <a className="btn secondary full" href="/verify">Choisir une autre méthode</a>
      </form>
    </main>
  );
}
