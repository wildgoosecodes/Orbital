import { supabase } from './supabaseClient';

// Speech only needs 16kHz; downsampling from the mic's native rate (usually
// 48kHz) cuts the upload to a third without hurting transcription.
const TARGET_SAMPLE_RATE = 16_000;
// Anything shorter is a tap or a cough, not something worth transcribing.
const MIN_RECORDING_SECONDS = 0.3;

export interface WavAudio {
  base64: string;
  mimeType: 'audio/wav';
}

export interface PcmRecording {
  /** Stops capturing and returns the audio as a WAV, or null if it was too short. */
  stop: () => WavAudio | null;
}

/** Records raw PCM straight off the mic stream and encodes it as 16-bit mono WAV,
 *  a format Gemini reliably accepts. Capturing samples directly (rather than
 *  MediaRecorder + decodeAudioData) avoids browsers failing to decode their own
 *  compressed recordings ("Unable to decode audio data"). */
export function startPcmRecording(stream: MediaStream): PcmRecording {
  const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioContextCtor();
  void audioCtx.resume();

  const source = audioCtx.createMediaStreamSource(stream);
  // ScriptProcessorNode is deprecated but universally supported, and avoids
  // shipping a separate AudioWorklet module for a simple sample tap.
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  // A processor only runs while connected to the destination; route it through
  // a muted gain so the mic isn't played back through the speakers.
  const mute = audioCtx.createGain();
  mute.gain.value = 0;

  const chunks: Float32Array[] = [];
  processor.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  source.connect(processor);
  processor.connect(mute);
  mute.connect(audioCtx.destination);

  let stopped = false;
  return {
    stop() {
      if (stopped) return null;
      stopped = true;
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      mute.disconnect();
      const sampleRate = audioCtx.sampleRate;
      void audioCtx.close();

      const total = chunks.reduce((n, c) => n + c.length, 0);
      if (total < sampleRate * MIN_RECORDING_SECONDS) return null;
      const samples = new Float32Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        samples.set(chunk, offset);
        offset += chunk.length;
      }
      return encodeWav(downsample(samples, sampleRate, TARGET_SAMPLE_RATE), Math.min(sampleRate, TARGET_SAMPLE_RATE));
    },
  };
}

/** Averages each output sample over its window of input samples (a cheap low-pass). */
function downsample(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate <= toRate) return samples;
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

function encodeWav(samples: Float32Array, sampleRate: number): WavAudio {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  function writeString(offset: number, str: string) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { base64: btoa(binary), mimeType: 'audio/wav' };
}

/** Sends recorded audio to the transcribe-audio Edge Function and returns the text. */
export async function transcribeAudio(audio: WavAudio): Promise<string> {
  const { data, error } = await supabase.functions.invoke('transcribe-audio', {
    body: { audio: { data: audio.base64, mimeType: audio.mimeType } },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data.text as string;
}
