// ===================== modules/read-receipts =====================
// Отметки о прочтении (XEP-0333): отправка <displayed> и двойная галочка на своих исходящих.
import { handleDisplayedMarker, sendDisplayedMarker } from './displayed-marker.js';

export function init(api){
  api.provide('sendDisplayed', sendDisplayedMarker);
  api.provide('displayedReceived', handleDisplayedMarker);
}
