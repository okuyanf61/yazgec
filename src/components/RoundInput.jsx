import React, { useState } from 'react'
import './RoundInput.css'

function RoundInput({ players, currentRound, onRoundSubmit }) {
  const [roundData, setRoundData] = useState(
    players.map(() => ({ remainingScore: '', penalty: '' }))
  )

  const handleScoreChange = (index, field, value) => {
    const newData = [...roundData]
    newData[index][field] = value
    setRoundData(newData)
  }

  const handlePenaltyButton = (index, penaltyValue) => {
    const newData = [...roundData]
    const currentPenalty = parseInt(newData[index].penalty) || 0
    newData[index].penalty = currentPenalty + penaltyValue
    setRoundData(newData)
  }

  const handleRemainingScoreButton = (index, value) => {
    const newData = [...roundData]
    newData[index].remainingScore = value
    setRoundData(newData)
  }

  const handleSubmit = () => {
    const data = roundData.map(item => ({
      remainingScore: parseInt(item.remainingScore) || 0,
      penalty: parseInt(item.penalty) || 0
    }))
    onRoundSubmit(data)
    setRoundData(players.map(() => ({ remainingScore: '', penalty: '' })))
  }

  const canSubmit = roundData.every(
    item => item.remainingScore !== '' || item.penalty !== ''
  )

  return (
    <div className="round-input">
      <h2>El {currentRound} - Puan Girişi</h2>
      
      <div className="input-grid">
        {players.map((player, index) => (
          <div key={index} className="player-input-card">
            <h3>{player.name}</h3>
            <div className="input-group">
              <label>Elde Kalan Puan:</label>
              <input
                type="number"
                value={roundData[index].remainingScore}
                onChange={(e) => handleScoreChange(index, 'remainingScore', e.target.value)}
                placeholder="0"
                className="score-input"
              />
              <div className="quick-buttons-group">
                <button
                  type="button"
                  className={`quick-btn ${parseInt(roundData[index].remainingScore) === 202 ? 'active' : ''}`}
                  onClick={() => handleRemainingScoreButton(index, 202)}
                >
                  202 (El Açamama)
                </button>
                <button
                  type="button"
                  className={`quick-btn ${parseInt(roundData[index].remainingScore) === -101 ? 'active' : ''}`}
                  onClick={() => handleRemainingScoreButton(index, -101)}
                >
                  -101 (Bitme)
                </button>
                <button
                  type="button"
                  className={`quick-btn ${parseInt(roundData[index].remainingScore) === -202 ? 'active' : ''}`}
                  onClick={() => handleRemainingScoreButton(index, -202)}
                >
                  -202 (Çifte Bitme)
                </button>
              </div>
            </div>
            <div className="input-group">
              <label>Cezalar:</label>
              <input
                type="number"
                min="0"
                value={roundData[index].penalty}
                onChange={(e) => handleScoreChange(index, 'penalty', e.target.value)}
                placeholder="0"
                className="score-input"
              />
              <button
                type="button"
                className="quick-btn"
                onClick={() => handlePenaltyButton(index, 101)}
              >
                +101 Ceza Ekle
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="action-buttons">
        <button
          className="submit-btn"
          onClick={handleSubmit}
          disabled={!canSubmit}
        >
          El Sonuçlarını Kaydet
        </button>
      </div>
    </div>
  )
}

export default RoundInput
