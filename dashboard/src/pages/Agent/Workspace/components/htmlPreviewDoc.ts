const GUARD_MARKER = 'data-octop-preview-guard="1"';

// The preview runs in a sandboxed iframe; the dashboard's global overlay
// scrollbar cannot reach it.  Style its native bars to match that overlay.
const SCROLLBAR_CSS = `<style>
html{scrollbar-width:thin;scrollbar-color:rgba(128,128,128,.38) transparent}
::-webkit-scrollbar{width:5px;height:5px}
::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:rgba(128,128,128,.38);border-radius:999px}
::-webkit-scrollbar-thumb:hover,::-webkit-scrollbar-thumb:active{background:rgba(128,128,128,.55)}
::-webkit-scrollbar-corner{background:transparent}
</style>`;

const GUARD = `${SCROLLBAR_CSS}<base href="about:srcdoc"><script ${GUARD_MARKER}>document.addEventListener("click",function(e){var n=e.target;while(n&&n.tagName!=="A")n=n.parentElement;if(!n)return;var h=n.getAttribute("href")||"";if(h.charAt(0)!=="#")return;e.preventDefault();var id=h.slice(1);var el=id?(document.getElementById(id)||document.getElementsByName(id)[0]):null;if(el&&el.scrollIntoView)el.scrollIntoView();});</script>`;

/** Keep in-page anchors inside the sandboxed preview document. */
export function isolateHtmlPreview(content: string): string {
  if (content.includes(GUARD_MARKER)) return content;
  const head = content.match(/<head[^>]*>/i);
  if (head && head.index != null) {
    const at = head.index + head[0].length;
    return content.slice(0, at) + GUARD + content.slice(at);
  }
  const html = content.match(/<html[^>]*>/i);
  if (html && html.index != null) {
    const at = html.index + html[0].length;
    return content.slice(0, at) + `<head>${GUARD}</head>` + content.slice(at);
  }
  return `<!DOCTYPE html><html><head>${GUARD}</head><body>${content}</body></html>`;
}
