import { UsersRound } from "lucide-react";
import type { MatchDetails } from "@/types/football";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import { MatchEmpty, MatchPanel } from "./MatchPanel";

export function MatchPlayerStatistics({ details }: { details: MatchDetails }) {
  const section = details.pitchApi?.players;
  const hasValues =
    section?.available &&
    section.players.some((player) =>
      Object.values(player.stats).some((group) =>
        Object.values(group).some((stat) => stat.value !== null),
      ),
    );
  return (
    <MatchPanel
      title="Player statistics"
      icon={UsersRound}
      className="nm-player-stats"
    >
      {!section?.available ? (
        <MatchEmpty title="Player stats unavailable">
          Player match ratings and contributions will appear here when supplied
          by the provider.
        </MatchEmpty>
      ) : section.players.length === 0 || !hasValues ? (
        <MatchEmpty title="No player stats yet">
          Player statistics are not available for this match.
        </MatchEmpty>
      ) : (
        <div className="nm-player-table-wrap">
          <table className="nm-player-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Rating</th>
                <th scope="col">Min</th>
                <th scope="col">G</th>
                <th scope="col">A</th>
                <th scope="col">xG</th>
                <th scope="col">xA</th>
              </tr>
            </thead>
            <tbody>
              {[...section.players]
                .sort(
                  (a, b) =>
                    (b.stats.top_stats?.rating?.value ?? -1) -
                    (a.stats.top_stats?.rating?.value ?? -1),
                )
                .map((player) => {
                  const top = player.stats.top_stats ?? {};
                  const value = (key: string) => top[key]?.display ?? "—";
                  return (
                    <tr key={`${player.teamId}-${player.name}`}>
                      <th scope="row">
                        <span className="nm-player-cell">
                          <PlayerAvatar
                            name={player.name}
                            imageUrl={player.imageUrl}
                            className="nm-player-avatar"
                          />
                          <span>{player.name}</span>
                        </span>
                      </th>
                      <td>{value("rating")}</td>
                      <td>{value("minutes")}</td>
                      <td>{value("goals")}</td>
                      <td>{value("assists")}</td>
                      <td>{value("xg")}</td>
                      <td>{value("xa")}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </MatchPanel>
  );
}
