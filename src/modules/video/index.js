import { wireExclusivePlayback } from './exclusive-playback.js';
import { renderVideo } from './player.js';
import { captureVideoThumb } from './thumb.js';

export function init(api){
  wireExclusivePlayback();
  api.provide('renderVideo', renderVideo);
  api.provide('videoThumb', captureVideoThumb);
}
