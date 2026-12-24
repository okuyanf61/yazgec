import React from 'react'
import './FinalResults.css'

function FinalResults({ players, gameMode, teamInfo, onReset }) {
  const getSortedPlayers = () => {
    return [...players].sort((a, b) => {
      const scoreA = a.totalScore + a.totalPenalty
      const scoreB = b.totalScore + b.totalPenalty
      return scoreA - scoreB
    })
  }

  const getMedal = (position) => {
    switch (position) {
      case 0:
        return '🥇'
      case 1:
        return '🥈'
      case 2:
        return '🥉'
      default:
        return `#${position + 1}`
    }
  }

  const getPositionText = (position) => {
    switch (position) {
      case 0:
        return 'ŞAMPİYON'
      case 1:
        return '2.'
      case 2:
        return '3.'
      default:
        return `${position + 1}.`
    }
  }

  const calculateTeamScores = () => {
    if (gameMode === 'team' && teamInfo) {
      const teamSize = players.length / 2
      const team1Players = players.slice(0, teamSize)
      const team2Players = players.slice(teamSize)
      
      const team1Total = team1Players.reduce((sum, p) => sum + p.totalScore + p.totalPenalty, 0)
      const team2Total = team2Players.reduce((sum, p) => sum + p.totalScore + p.totalPenalty, 0)
      
      const teams = [
        {
          names: teamInfo.team1,
          total: team1Total,
          players: team1Players
        },
        {
          names: teamInfo.team2,
          total: team2Total,
          players: team2Players
        }
      ].sort((a, b) => a.total - b.total)
      
      return teams
    }
    return null
  }

  const teamScores = calculateTeamScores()
  const sortedPlayers = getSortedPlayers()

  return (
    <div className="final-results">
      <div className="final-header">
        <h1>🏆 Oyun Bitti!</h1>
        <p className="final-subtitle">Final Sıralaması</p>
      </div>

      {gameMode === 'team' && teamScores ? (
        <div className="team-results">
          {teamScores.map((team, index) => (
            <div key={index} className={`team-result-card ${index === 0 ? 'champion' : ''}`}>
              <div className="team-medal">{getMedal(index)}</div>
              <div className="team-info">
                <h2 className="team-position">{getPositionText(index)}</h2>
                <h3 className="team-names">{team.names.join(' & ')}</h3>
                <div className="team-total-score">{team.total} Puan</div>
                <div className="team-breakdown">
                  {team.players.map((player, idx) => (
                    <div key={idx} className="team-player-score">
                      {player.name}: {player.totalScore} + {player.totalPenalty} = {player.totalScore + player.totalPenalty}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="player-results">
          {sortedPlayers.map((player, index) => {
            const finalScore = player.totalScore + player.totalPenalty
            return (
              <div key={index} className={`player-result-card ${index === 0 ? 'champion' : index === 1 ? 'second' : index === 2 ? 'third' : ''}`}>
                <div className="player-medal">{getMedal(index)}</div>
                <div className="player-info">
                  <h2 className="player-position">{getPositionText(index)}</h2>
                  <h3 className="player-name">{player.name}</h3>
                  <div className="player-total-score">{finalScore} Puan</div>
                  <div className="player-breakdown">
                    <span>Puan: {player.totalScore}</span>
                    <span>Cezalar: {player.totalPenalty}</span>
                    <span>Toplam: {finalScore}</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <button className="new-game-btn" onClick={onReset}>
        Yeni Oyun Başlat
      </button>
    </div>
  )
}

export default FinalResults
