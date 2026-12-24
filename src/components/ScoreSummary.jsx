import React from 'react'
import './ScoreSummary.css'

function ScoreSummary({ players, rounds, gameMode, teamInfo, showFinal }) {
  const calculateFinalScores = () => {
    if (gameMode === 'team' && teamInfo) {
      const teamSize = players.length / 2
      const team1Players = players.slice(0, teamSize)
      const team2Players = players.slice(teamSize)
      
      const team1Total = team1Players.reduce((sum, p) => sum + p.totalScore + p.totalPenalty, 0)
      const team2Total = team2Players.reduce((sum, p) => sum + p.totalScore + p.totalPenalty, 0)
      
      return {
        team1: {
          names: teamInfo.team1,
          total: team1Total,
          players: team1Players
        },
        team2: {
          names: teamInfo.team2,
          total: team2Total,
          players: team2Players
        }
      }
    }
    return null
  }

  const teamScores = calculateFinalScores()

  const getSortedPlayers = () => {
    return [...players].sort((a, b) => {
      const scoreA = a.totalScore + a.totalPenalty
      const scoreB = b.totalScore + b.totalPenalty
      return scoreA - scoreB
    })
  }

  return (
    <div className="score-summary">
      <h2>{showFinal ? '🏆 Final Skorları' : '📊 Mevcut Skorlar'}</h2>
      
      {gameMode === 'team' && teamScores ? (
        <div className="team-scores">
          <div className={`team-score-card ${teamScores.team1.total < teamScores.team2.total ? 'winner' : ''}`}>
            <h3>Eş 1: {teamScores.team1.names.join(' & ')}</h3>
            <div className="team-total">Toplam: {teamScores.team1.total}</div>
            <div className="team-details">
              {teamScores.team1.players.map((player, idx) => (
                <div key={idx} className="player-detail">
                  <span>{player.name}:</span>
                  <span>{player.totalScore} + {player.totalPenalty} = {player.totalScore + player.totalPenalty}</span>
                </div>
              ))}
            </div>
          </div>
          
          <div className={`team-score-card ${teamScores.team2.total < teamScores.team1.total ? 'winner' : ''}`}>
            <h3>Eş 2: {teamScores.team2.names.join(' & ')}</h3>
            <div className="team-total">Toplam: {teamScores.team2.total}</div>
            <div className="team-details">
              {teamScores.team2.players.map((player, idx) => (
                <div key={idx} className="player-detail">
                  <span>{player.name}:</span>
                  <span>{player.totalScore} + {player.totalPenalty} = {player.totalScore + player.totalPenalty}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="player-scores">
          {getSortedPlayers().map((player, index) => {
            const finalScore = player.totalScore + player.totalPenalty
            return (
              <div key={index} className="player-score-card">
                <div className="player-rank">#{index + 1}</div>
                <div className="player-info">
                  <h3>{player.name}</h3>
                  <div className="score-breakdown">
                    <span>Toplam Puan: {player.totalScore}</span>
                    <span>Cezalar: {player.totalPenalty}</span>
                    <span className="final-score">Toplam: {finalScore}</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {rounds.length > 0 && (
        <div className="rounds-history">
          <h3>El Geçmişi</h3>
          <div className="rounds-list">
            {rounds.map((round, idx) => (
              <div key={idx} className="round-item">
                <span className="round-number">El {round.round}:</span>
                <div className="round-scores">
                  {round.data.map((data, playerIdx) => (
                    <span key={playerIdx} className="round-score">
                      {players[playerIdx].name}: {data.remainingScore} (C: {data.penalty})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default ScoreSummary
