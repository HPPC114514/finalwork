import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: true });

export const ALLOWED_MD_ELEMENTS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "br",
  "hr",
  "blockquote",
  "pre",
  "code",
  "ul",
  "ol",
  "li",
  "strong",
  "b",
  "em",
  "i",
  "del",
  "s",
  "a",
  "img",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "input",
  "span",
  "div",
  "details",
  "summary",
  "sup",
  "sub",
  "kbd",
];

export const ALLOWED_MD_ATTRIBUTES = [
  "href",
  "title",
  "src",
  "alt",
  "class",
  "align",
  "type",
  "checked",
  "disabled",
  "open",
];

const CONTROL_CHARS = /[\u0000-\u001f\u007f]+/g;

export function sanitizeUrl(
  raw: string | null | undefined,
  kind: "link" | "image",
): string | null {
  if (!raw) return null;
  const value = raw.replace(CONTROL_CHARS, "").trim();
  if (!value || value.startsWith("//")) return null;
  if (kind === "link") {
    if (value.startsWith("#") || value.startsWith("/")) return value;
    try {
      const parsed = new URL(value);
      return ["http:", "https:", "mailto:"].includes(parsed.protocol)
        ? parsed.href
        : null;
    } catch {
      return null;
    }
  }
  if (value.startsWith("/api/uploads/")) return value;
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export function markdownToHtml(md: string): string {
  return marked.parse(md, { async: false }) as string;
}

let domPurifyPromise:
  | Promise<typeof import("dompurify")["default"]>
  | undefined;

function loadDOMPurify() {
  // 按需分包加载：支持原生 Sanitizer API 的浏览器无需下载 DOMPurify
  domPurifyPromise ??= import("dompurify").then((mod) => mod.default ?? mod);
  return domPurifyPromise;
}

type SanitizingElement = HTMLElement & {
  setHTML: (
    html: string,
    options?: {
      sanitizer: { elements: string[]; attributes: string[] };
    },
  ) => void;
};

export async function renderSafeMarkdown(
  el: HTMLElement,
  md: string,
): Promise<void> {
  const rawHtml = markdownToHtml(md);

  if ("setHTML" in Element.prototype) {
    (el as SanitizingElement).setHTML(rawHtml, {
      sanitizer: {
        elements: ALLOWED_MD_ELEMENTS,
        attributes: ALLOWED_MD_ATTRIBUTES,
      },
    });
  } else {
    const DOMPurify = await loadDOMPurify();
    el.innerHTML = DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS: [...ALLOWED_MD_ELEMENTS, "#text"],
      ALLOWED_ATTR: ALLOWED_MD_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
      ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|\/api\/uploads\/|#)/i,
    });
  }

  for (const anchor of el.querySelectorAll("a")) {
    const safeHref = sanitizeUrl(anchor.getAttribute("href"), "link");
    if (!safeHref) {
      anchor.removeAttribute("href");
    } else {
      anchor.setAttribute("href", safeHref);
      if (/^https?:\/\//i.test(safeHref)) {
        anchor.setAttribute("target", "_blank");
        anchor.setAttribute("rel", "noopener noreferrer");
      }
    }
  }

  for (const img of el.querySelectorAll("img")) {
    const safeSrc = sanitizeUrl(img.getAttribute("src"), "image");
    if (!safeSrc) {
      img.remove();
    } else {
      img.setAttribute("src", safeSrc);
      img.setAttribute("loading", "lazy");
      img.setAttribute("referrerpolicy", "no-referrer");
    }
  }

  for (const input of el.querySelectorAll("input")) {
    if (input.getAttribute("type") !== "checkbox") {
      input.remove();
    } else {
      input.disabled = true;
    }
  }
}
