interface RagMessageRendererProps {
  text: string;
  isDanger?: boolean;
}

const SAFETY_HEADER_RE =
  /^(?:important safety information|አስፈላጊ የደህንነት መረጃ|odeeffannoo nageenyaa barbaachisaa|ኣገዳሲ ናይ ድሕነት ሓበሬታ)$/i;

/**
 * Renders structured AI advisor replies cleanly on small popups/mobile screens:
 * supports bold section headers (**Heading** or ### Heading), bullet lists, and safety callouts.
 */
export default function RagMessageRenderer({
  text,
  isDanger = false,
}: RagMessageRendererProps) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-2.5 text-[13px] leading-relaxed text-[#1E262C]">
      {blocks.map((block, blockIdx) => {
        const lines = block
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);

        if (lines.length === 0) return null;

        let heading = "";
        let bodyLines = lines;

        const firstLine = lines[0];
        const boldMatch = firstLine.match(/^\*\*(.+?)\*\*$/);
        const mdHeadingMatch = firstLine.match(/^#{1,4}\s+(.+)$/);

        if (boldMatch) {
          heading = boldMatch[1].replace(/:$/, "").trim();
          bodyLines = lines.slice(1);
        } else if (mdHeadingMatch) {
          heading = mdHeadingMatch[1].replace(/:$/, "").trim();
          bodyLines = lines.slice(1);
        }

        const isSafetySection = heading ? SAFETY_HEADER_RE.test(heading) : false;

        return (
          <div
            key={`blk-${blockIdx}`}
            className={
              isSafetySection || (isDanger && blockIdx === 0 && !heading)
                ? "rounded-xl border border-red-200 bg-red-50/90 px-2.5 py-2 text-red-900"
                : ""
            }
          >
            {heading && (
              <p
                className={`mb-1 text-[11px] font-bold uppercase tracking-wide ${
                  isSafetySection ? "text-red-800" : "text-[#1E262C]"
                }`}
              >
                {heading}
              </p>
            )}

            {bodyLines.length > 0 && (
              <div className="space-y-1">
                {bodyLines.map((line, lineIdx) => {
                  const isBullet = /^[-*•]\s+/.test(line);
                  const cleanLine = isBullet
                    ? line.replace(/^[-*•]\s+/, "")
                    : line;
                  return isBullet ? (
                    <div
                      key={`ln-${lineIdx}`}
                      className="flex items-start gap-1.5 pl-1"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5CE1E6]" />
                      <span className="whitespace-pre-wrap">{cleanLine}</span>
                    </div>
                  ) : (
                    <p key={`ln-${lineIdx}`} className="whitespace-pre-wrap">
                      {cleanLine}
                    </p>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
