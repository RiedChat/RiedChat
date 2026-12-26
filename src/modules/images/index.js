import { setHTML } from '../../core/safe-html.js';
import { imageLinkHtml } from '../../ui/chat-view/media-placeholder.js';

export function init(api){
  api.provide('renderImage', (host, blobUrl) => setHTML(host, imageLinkHtml(blobUrl)));
}
