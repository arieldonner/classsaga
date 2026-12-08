import { useMemo } from "react";

import "./MasteryGrid.css";

// The mastery grid.
//
// This is the motivating surface for an older student: "54 of 78 automatic" is
// progress toward a real finish line, and it is honest about where the gaps
// are. It is deliberately NOT a praise animation -- a middle schooler reads
// confetti as being handled, but reads a filling grid as getting somewhere.
//
// Shared by the student's own progress view and the teacher's student detail
// page, so it takes data rather than fetching.
const LEVEL_CLASS = ["mastery-none", "mastery-learning", "mastery-solid", "mastery-automatic"];

const MasteryGrid = ({ grid, masteryNames = [], criteria = [], compact = false }) => {
    // Cells arrive as a flat upper-triangle list; the grid needs them
    // addressable by coordinate.
    const byFact = useMemo(() => {
        const map = new Map();
        (grid?.cells ?? []).forEach((cell) => map.set(`${cell.a}:${cell.b}`, cell));
        return map;
    }, [grid]);

    if (!grid) return null;

    const { values, counts, total, automatic } = grid;
    const pct = total ? Math.round((automatic / total) * 100) : 0;

    return (
        <div className="mastery-grid-wrap">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <div>
                    <strong>
                        {automatic} of {total} facts automatic
                    </strong>
                    <span className="text-muted ms-2">{pct}%</span>
                </div>

                <div className="d-flex flex-wrap gap-3 small">
                    {LEVEL_CLASS.map((cls, level) => (
                        <span key={cls} className="d-inline-flex align-items-center gap-1">
                            <span className={`mastery-key ${cls}`} aria-hidden="true" />
                            {masteryNames[level] ?? `Level ${level}`}
                            <span className="text-muted">({counts?.[level] ?? 0})</span>
                        </span>
                    ))}
                </div>
            </div>

            {/* What it actually takes to move a fact up. The wording comes
                from the server, built from the same constants the grading uses,
                so it cannot drift from the real rule. */}
            {criteria.length > 0 && (
                <ul className="mastery-criteria small mb-3">
                    {criteria
                        .filter((c) => c.level > 0)
                        .map((c) => (
                            <li key={c.level}>
                                <span className={`mastery-key ${LEVEL_CLASS[c.level]}`} aria-hidden="true" />
                                <strong>{c.name}</strong> — {c.how}
                            </li>
                        ))}
                </ul>
            )}

            <div className="progress mastery-progress mb-3" aria-hidden="true">
                <div className="progress-bar" style={{ width: `${pct}%` }} />
            </div>

            <div className="table-responsive">
                <table className={`mastery-grid ${compact ? "mastery-grid-compact" : ""}`}>
                    <caption className="visually-hidden">
                        Multiplication facts by mastery level. Only each pair is shown once, since
                        a times b and b times a are the same fact.
                    </caption>
                    <thead>
                        <tr>
                            <th scope="col">
                                <span className="visually-hidden">Factor</span>
                            </th>
                            {values.map((v) => (
                                <th key={v} scope="col">
                                    {v}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {values.map((row) => (
                            <tr key={row}>
                                <th scope="row">{row}</th>
                                {values.map((col) => {
                                    // Commutative facts are stored once, so the
                                    // lower triangle mirrors the upper one.
                                    const a = Math.min(row, col);
                                    const b = Math.max(row, col);
                                    const cell = byFact.get(`${a}:${b}`);
                                    const level = cell?.level ?? 0;

                                    return (
                                        <td
                                            key={col}
                                            className={`mastery-cell ${LEVEL_CLASS[level]}`}
                                            title={`${row} x ${col} = ${cell?.answer ?? row * col} — ${
                                                masteryNames[level] ?? ""
                                            }`}
                                        >
                                            <span className="visually-hidden">
                                                {row} times {col} is {masteryNames[level] ?? level}
                                            </span>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default MasteryGrid;
