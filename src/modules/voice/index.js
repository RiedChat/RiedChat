import { mountVoicePlayer } from './player/mount.js';
import { wireVoiceRecorder } from './recorder.js';
import './voice.css';

export function init(api){
  api.provide('startVoiceRecording', wireVoiceRecorder());
  api.provide('audioPlayer', mountVoicePlayer);
}
