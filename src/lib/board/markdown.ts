export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "link"; href: string; children: Inline[] };

export type Block =
  | { type: "h"; level: 1 | 2 | 3; children: Inline[] }
  | { type: "p"; children: Inline[] }
  | { type: "ul"; items: Inline[][] }
  | { type: "ol"; items: Inline[][] };

function hasAsciiControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) <= 0x1f) return true;
  }
  return false;
}

/** Allow only http(s) and mailto. Never javascript:, data:, or raw HTML. */
export function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^https?:\/\//i.test(url)) {
    if (hasAsciiControl(url) || /[\s<>]/.test(url)) return null;
    return url;
  }
  if (/^mailto:/i.test(url)) {
    const rest = url.slice("mailto:".length);
    if (!rest || hasAsciiControl(url) || /[\s<>]/.test(url)) return null;
    return url;
  }
  return null;
}

export function parseInline(input: string): Inline[] {
  const out: Inline[] = [];
  let index = 0;

  const pushText = (text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.type === "text") last.text += text;
    else out.push({ type: "text", text });
  };

  while (index < input.length) {
    if (input.startsWith("`", index)) {
      const end = input.indexOf("`", index + 1);
      if (end > index) {
        out.push({ type: "code", text: input.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }

    if (input.startsWith("[", index)) {
      const match = /^\[([^\]]+)\]\(([^)]+)\)/.exec(input.slice(index));
      if (match) {
        const href = safeHref(match[2] ?? "");
        if (href) {
          out.push({ type: "link", href, children: parseInline(match[1] ?? "") });
          index += match[0].length;
          continue;
        }
      }
    }

    if (input.startsWith("**", index)) {
      const end = input.indexOf("**", index + 2);
      if (end > index + 1) {
        out.push({ type: "strong", children: parseInline(input.slice(index + 2, end)) });
        index = end + 2;
        continue;
      }
    }

    if (input.startsWith("*", index)) {
      const end = input.indexOf("*", index + 1);
      if (end > index) {
        out.push({ type: "em", children: parseInline(input.slice(index + 1, end)) });
        index = end + 1;
        continue;
      }
    }

    pushText(input[index] ?? "");
    index += 1;
  }

  return out;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length as 1 | 2 | 3;
      blocks.push({ type: "h", level, children: parseInline(heading[2] ?? "") });
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: Inline[][] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index] ?? "")) {
        items.push(parseInline((lines[index] ?? "").replace(/^[-*]\s+/, "")));
        index += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: Inline[][] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index] ?? "")) {
        items.push(parseInline((lines[index] ?? "").replace(/^\d+\.\s+/, "")));
        index += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    blocks.push({ type: "p", children: parseInline(line) });
    index += 1;
  }

  return blocks;
}

export function collectHrefs(blocks: Block[]): string[] {
  const hrefs: string[] = [];
  const walk = (inlines: Inline[]) => {
    for (const node of inlines) {
      if (node.type === "link") {
        hrefs.push(node.href);
        walk(node.children);
      } else if (node.type === "strong" || node.type === "em") {
        walk(node.children);
      }
    }
  };
  for (const block of blocks) {
    if (block.type === "p" || block.type === "h") walk(block.children);
    if (block.type === "ul" || block.type === "ol") block.items.forEach(walk);
  }
  return hrefs;
}

export function flattenText(blocks: Block[]): string {
  const parts: string[] = [];
  const walk = (inlines: Inline[]) => {
    for (const node of inlines) {
      if (node.type === "text" || node.type === "code") parts.push(node.text);
      else walk(node.children);
    }
  };
  for (const block of blocks) {
    if (block.type === "p" || block.type === "h") walk(block.children);
    if (block.type === "ul" || block.type === "ol") block.items.forEach(walk);
  }
  return parts.join("");
}
