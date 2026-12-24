import React from 'react'
import './GameBoard.css'
import RoundInput from './RoundInput'
import ScoreSummary from './ScoreSummary'
import FinalResults from './FinalResults'

function GameBoard({
  gameMode,
  players,
  rounds,
  currentRound,
  maxRounds,
  isGameFinished,
  onRoundSubmit,
  onReset
}) {

  const getTeamInfo = () => {
    if (gameMode === 'team') {
      const teamSize = players.length / 2
      return {
        team1: players.slice(0, teamSize).map(p => p.name),
        team2: players.slice(teamSize).map(p => p.name)
      }
    }
    return null
  }

  const teamInfo = getTeamInfo()

  return (
    <div className="game-board">
      <div className="board-header">
        <h1>🎮 101 Yazboz</h1>
        <div className="header-info">
          <span className="round-info">El {currentRound} / {maxRounds}</span>
          <button className="reset-btn" onClick={onReset}>
            Yeni Oyun
          </button>
        </div>
      </div>

      {gameMode === 'team' && teamInfo && (
        <div className="teams-display">
          <div className="team-card">
            <h3>Eş 1</h3>
            <p>{teamInfo.team1.join(' & ')}</p>
          </div>
          <div className="team-card">
            <h3>Eş 2</h3>
            <p>{teamInfo.team2.join(' & ')}</p>
          </div>
        </div>
      )}

      <ScoreSummary
        players={players}
        rounds={rounds}
        gameMode={gameMode}
        teamInfo={teamInfo}
        showFinal={isGameFinished}
      />

      {isGameFinished ? (
        <FinalResults
          players={players}
          gameMode={gameMode}
          teamInfo={teamInfo}
          onReset={onReset}
        />
      ) : (
        <RoundInput
          players={players}
          currentRound={currentRound}
          onRoundSubmit={onRoundSubmit}
        />
      )}
    </div>
  )
}

export default GameBoard
