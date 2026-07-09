import { useEffect, useRef, useState } from "react";

/**
 * useVoiceRecognition — thin wrapper around the browser Web Speech API.
 * Returns { supported, listening, start, stop } and calls onFinal(text) on
 * each finalized transcript chunk.
 */
export default function useVoiceRecognition({ onFinal, lang = "en-US" } = {}) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const recogRef = useRef(null);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    setSupported(true);
    const r = new SR();
    r.continuous = true;
    r.interimResults = false;
    r.lang = lang;
    r.onresult = (e) => {
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) text += e.results[i][0].transcript;
      }
      if (text.trim() && onFinal) onFinal(text.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recogRef.current = r;
    return () => { try { r.stop(); } catch (_e) { /* noop */ } };
  }, [lang, onFinal]);

  const start = () => { try { recogRef.current?.start(); setListening(true); } catch (_e) { /* noop */ } };
  const stop = () => { try { recogRef.current?.stop(); } catch (_e) { /* noop */ } setListening(false); };

  return { supported, listening, start, stop };
}
