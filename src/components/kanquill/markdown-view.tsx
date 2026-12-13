import type { ReactNode } from "react";
import { parseMarkdown, type Inline } from "@/lib/board/markdown";

function renderInline(nodes: Inline[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    if (node.type === "text") return <span key={key}>{node.text}</span>;
    if (node.type === "code") return <code key={key}>{node.text}</code>;
    if (node.type === "strong")
      return <strong key={key}>{renderInline(node.children, key)}</strong>;
    if (node.type === "em") return <em key={key}>{renderInline(node.children, key)}</em>;
    return (
      <a key={key} href={node.href} target="_blank" rel="noopener noreferrer">
        {renderInline(node.children, key)}
      </a>
    );
  });
}

export function MarkdownView({ source }: { source: string }) {
  const blocks = parseMarkdown(source);
  if (blocks.length === 0) return <p className="text-muted">No description</p>;
  return (
    <div className="markdown break-anywhere text-sm">
      {blocks.map((block, index) => {
        if (block.type === "h") {
          const Tag = block.level === 1 ? "h2" : "h3";
          return <Tag key={index}>{renderInline(block.children, `h-${index}`)}</Tag>;
        }
        if (block.type === "ul" || block.type === "ol") {
          const Tag = block.type === "ul" ? "ul" : "ol";
          return (
            <Tag key={index} className={block.type === "ul" ? "list-disc" : "list-decimal"}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item, `li-${index}-${itemIndex}`)}</li>
              ))}
            </Tag>
          );
        }
        return <p key={index}>{renderInline(block.children, `p-${index}`)}</p>;
      })}
    </div>
  );
}
