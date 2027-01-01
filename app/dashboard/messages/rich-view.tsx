import type { ReactNode } from "react";
import { linkClass } from "../grades/styles";
import { fonts, type Line, type Piece, toParts } from "./rich";

function PieceView({ piece }: { piece: Piece }) {
  const { text, bold, italic, underline, strike, link } = piece;
  let shown: ReactNode = text;
  if (bold) shown = <strong>{shown}</strong>;
  if (italic) shown = <em>{shown}</em>;
  if (underline) shown = <u>{shown}</u>;
  if (strike) shown = <s>{shown}</s>;
  if (link) {
    shown = (
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        // Shows where it really goes, whatever its text says.
        title={link}
        className={`${linkClass} underline`}
      >
        {shown}
      </a>
    );
  }
  const className = [
    piece.color && `mail-text-${piece.color}`,
    piece.highlight && `mail-mark-${piece.highlight}`,
    piece.size && `mail-size-${piece.size}`,
  ]
    .filter(Boolean)
    .join(" ");
  if (!className && !piece.font) return shown;
  return (
    <span
      className={className || undefined}
      style={piece.font && { fontFamily: fonts[piece.font].family }}
    >
      {shown}
    </span>
  );
}

const Pieces = ({ line }: { line: Line }) =>
  line.pieces.length > 0
    ? line.pieces.map((piece, index) => <PieceView key={index} piece={piece} />)
    : // Keeps an empty line's height.
      "\u200b";

/** A message, the way its sender formatted it. */
export default function RichView({ lines }: { lines: Line[] }) {
  return (
    <div className="mail">
      {toParts(lines).map((part, index) => {
        if (!part.list) {
          const { align, indent = 0 } = part.line;
          return (
            <p
              key={index}
              style={{ textAlign: align, marginLeft: `${indent * 2}rem` }}
            >
              <Pieces line={part.line} />
            </p>
          );
        }
        const List = part.list === "bullets" ? "ul" : "ol";
        return (
          <List
            key={index}
            start={part.list === "numbers" ? part.start : undefined}
            style={{ marginLeft: `${part.indent * 2}rem` }}
          >
            {part.lines.map((line, place) => (
              <li key={place} style={{ textAlign: line.align }}>
                <Pieces line={line} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
