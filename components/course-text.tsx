export function CourseText({ content }: { content: string }) {
  return content.split(/\r?\n/).map((line, index) => {
    if (!line.trim()) return null;
    if (line.startsWith("## ")) return <h4 key={index}>{line.slice(3)}</h4>;
    if (line.startsWith("# ")) return <h3 key={index}>{line.slice(2)}</h3>;
    return <p key={index}>{line.startsWith("- ") ? "• " + line.slice(2) : line}</p>;
  });
}
