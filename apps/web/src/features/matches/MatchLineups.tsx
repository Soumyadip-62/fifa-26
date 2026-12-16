import { useId, useState } from "react";
import Image from "next/image";
import { UsersRound, ShieldCheck } from "lucide-react";
import type { Lineup, MatchDetails } from "@/types/football";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import { MatchPanel } from "./MatchPanel";

function formation(value?: string) {
  if (!value || !/^\d(?:-\d){1,4}$/.test(value)) return null;
  const lines = value.split("-").map(Number);
  return lines.every((n) => n > 0 && n <= 5) &&
    lines.reduce((a, b) => a + b, 0) === 10
    ? [1, ...lines]
    : null;
}

function playerLabelPosition(x: number, y: number) {
  if (x <= 0.15) return "left";
  if (x >= 0.85) return "right";
  if (x <= 0.35) return "right";
  if (x >= 0.65) return "left";
  return y < 0.5 ? "bottom" : "top";
}

function playerInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  );
}

function FormationShape({
  lineup,
  side,
  unavailableLabel,
}: {
  lineup?: Lineup;
  side: "home" | "away";
  unavailableLabel: string;
}) {
  const lines = formation(lineup?.formation);
  return (
    <div className={`nm-formation nm-formation-${side}`}>
      {lines ? (
        lines.map((count, index) => (
          <div
            className="nm-formation-line"
            key={index}
            aria-label={`${count} ${count === 1 ? "player" : "players"}`}
          >
            {Array.from({ length: count }, (_, player) => (
              <span className="nm-player-dot" key={player} />
            ))}
          </div>
        ))
      ) : (
        <span className="nm-formation-pending">
          <ShieldCheck aria-hidden="true" />
          {unavailableLabel}
        </span>
      )}
    </div>
  );
}

function PitchLineupPanel({ details }: { details: MatchDetails }) {
  const data = details.pitchApi?.lineups;
  if (!data?.available) return null;
  const sides = [
    [details.homeTeam, data.home],
    [details.awayTeam, data.away],
  ] as const;
  return (
    <MatchPanel title="Team lineups" icon={UsersRound} className="nm-lineups">
      <div className="nm-lineup-content has-players nm-pitchapi-lineup">
        <div className="nm-pitch-wrap">
          <div className="nm-pitch" role="img" aria-label="Match formations">
            <div className="nm-pitch-boundary" aria-hidden="true">
              <span className="nm-pitch-half" />
              <span className="nm-pitch-circle" />
              <span className="nm-pitch-box home" />
              <span className="nm-pitch-box away" />
              <span className="nm-pitch-six home" />
              <span className="nm-pitch-six away" />
            </div>
            {sides.map(([team, lineup]) => (
              <div
                key={team.id}
                className={`nm-pitch-side nm-pitch-side-${team.id === details.homeTeam.id ? "home" : "away"}`}
              >
                {lineup.starters.map((player) => (
                  <span
                    key={player.name}
                    className={`nm-pitch-player nm-pitch-player-label-${playerLabelPosition(player.x, player.y)}`}
                    style={{
                      left: `${player.x * 100}%`,
                      top: `${player.y * 100}%`,
                    }}
                    title={`${player.shirtNumber} ${player.name}`}
                  >
                    <PlayerAvatar
                      name={player.name}
                      imageUrl={player.imageUrl}
                      className="nm-pitch-player-avatar"
                    />
                    <b>{player.shirtNumber}</b>
                    <span
                      className="nm-pitch-player-name"
                      aria-label={player.name}
                    >
                      {playerInitials(player.name)}
                    </span>
                  </span>
                ))}
              </div>
            ))}
          </div>
          <span className="nm-pitch-caption">
            {sides
              .map(
                ([team, lineup]) =>
                  `${team.shortName || team.name} ${lineup.formation}`,
              )
              .join(" · ")}
          </span>
        </div>
        <div className="nm-rosters">
          <h3>
            <ShieldCheck aria-hidden="true" /> Starting XI
          </h3>
          {sides.map(([team, lineup]) => (
            <div key={team.id} className="nm-roster-team">
              <h4>
                {team.logoUrl ? (
                  <Image src={team.logoUrl} alt="" width={20} height={24} />
                ) : null}
                {team.name}
                <small>{lineup.confirmed ? "Confirmed" : "Predicted"}</small>
              </h4>
              {lineup.coach ? (
                <p className="nm-lineup-coach">Coach: {lineup.coach}</p>
              ) : null}
              <ul>
                {lineup.starters.map((player) => (
                  <li key={player.name}>
                    <PlayerAvatar
                      name={player.name}
                      imageUrl={player.imageUrl}
                      className="nm-lineup-avatar"
                    />
                    <span>
                      <b>{player.shirtNumber}</b> {player.name}
                      {player.captain ? " (C)" : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <details className="nm-substitutes">
                <summary>
                  Bench <span>{lineup.substitutes.length}</span>
                </summary>
                <ul>
                  {lineup.substitutes.map((player) => (
                    <li key={player.name}>
                      <PlayerAvatar
                        name={player.name}
                        imageUrl={player.imageUrl}
                        className="nm-lineup-avatar"
                      />
                      <span>
                        <b>{player.shirtNumber}</b> {player.name}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ))}
        </div>
      </div>
    </MatchPanel>
  );
}

export function MatchLineups({ details }: { details: MatchDetails }) {
  if (details.pitchApi?.lineups?.available)
    return <PitchLineupPanel details={details} />;
  const { homeTeam, awayTeam, lineups } = details;
  const state = details.availability?.lineups?.state;
  const pending =
    state === "pending" || (!state && details.match.status === "upcoming");
  const unavailableLabel = pending
    ? "Awaiting formation"
    : state === "not_applicable"
      ? "Not applicable"
      : "Formation unavailable";
  const [selected, setSelected] = useState(homeTeam.id);
  const id = useId();
  const teams = [homeTeam, awayTeam];
  const hasPlayers = lineups.some((lineup) => lineup.starters.length);
  const hasFormation = lineups.some((lineup) => formation(lineup.formation));
  return (
    <MatchPanel title="Team lineups" icon={UsersRound} className="nm-lineups">
      <div
        className="nm-team-switch"
        role="group"
        aria-label="Choose starting lineup"
      >
        {teams.map((team) => {
          const lineup = lineups.find((lineup) => lineup.teamId === team.id);
          return (
            <button
              type="button"
              key={team.id}
              aria-pressed={selected === team.id}
              aria-controls={`${id}-${team.id}`}
              onClick={() => setSelected(team.id)}
            >
              {team.logoUrl ? (
                <Image src={team.logoUrl} alt="" width={24} height={28} />
              ) : null}
              <span>{team.shortName || team.name}</span>
              <small>
                {formation(lineup?.formation)
                  ? lineup?.formation
                  : pending
                    ? "Pending"
                    : state === "not_applicable"
                      ? "Not applicable"
                      : "Unavailable"}
              </small>
            </button>
          );
        })}
      </div>
      <div className={`nm-lineup-content ${hasPlayers ? "has-players" : ""}`}>
        <div className="nm-pitch-wrap">
          <div
            className="nm-pitch"
            role="img"
            aria-label={
              hasFormation
                ? `${homeTeam.name} ${lineups.find((l) => l.teamId === homeTeam.id)?.formation || "formation unavailable"} versus ${awayTeam.name} ${lineups.find((l) => l.teamId === awayTeam.id)?.formation || "formation unavailable"}. Published formation shapes.`
                : `Football pitch. ${unavailableLabel}.`
            }
          >
            <div className="nm-pitch-boundary" aria-hidden="true">
              <span className="nm-pitch-half" />
              <span className="nm-pitch-circle" />
              <span className="nm-pitch-box home" />
              <span className="nm-pitch-box away" />
              <span className="nm-pitch-six home" />
              <span className="nm-pitch-six away" />
            </div>
            <FormationShape
              lineup={lineups.find((lineup) => lineup.teamId === homeTeam.id)}
              side="home"
              unavailableLabel={unavailableLabel}
            />
            <FormationShape
              lineup={lineups.find((lineup) => lineup.teamId === awayTeam.id)}
              side="away"
              unavailableLabel={unavailableLabel}
            />
          </div>
          <span className="nm-pitch-caption">
            {hasFormation
              ? "Published formation shapes"
              : pending
                ? "Confirmed formations are pending"
                : state === "not_applicable"
                  ? "Formations do not apply to this fixture"
                  : "The provider has not supplied confirmed formations"}
          </span>
        </div>
        <div className="nm-rosters">
          <h3>
            <ShieldCheck aria-hidden="true" />
            Starting XI
          </h3>
          {teams.map((team) => {
            const lineup = lineups.find((lineup) => lineup.teamId === team.id);
            return (
              <div
                key={team.id}
                id={`${id}-${team.id}`}
                className="nm-roster-team"
                data-active={selected === team.id}
              >
                <h4>
                  {team.logoUrl ? (
                    <Image src={team.logoUrl} alt="" width={20} height={24} />
                  ) : null}
                  {team.name}
                </h4>
                {lineup?.starters.length ? (
                  <>
                    <ul>
                      {lineup.starters.map((name, index) => (
                        <li key={`${name}-${index}`}>
                          <span aria-hidden="true" className="nm-roster-dot" />
                          {name}
                        </li>
                      ))}
                    </ul>
                    {lineup.substitutes.length ? (
                      <details className="nm-substitutes">
                        <summary>
                          Substitutes <span>{lineup.substitutes.length}</span>
                        </summary>
                        <ul>
                          {lineup.substitutes.map((name, index) => (
                            <li key={`${name}-${index}`}>{name}</li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </>
                ) : (
                  <p className="nm-roster-empty">
                    {pending
                      ? "The starting lineup is pending."
                      : state === "not_applicable"
                        ? "A starting lineup does not apply to this fixture."
                        : "The provider has not supplied a starting lineup."}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </MatchPanel>
  );
}
