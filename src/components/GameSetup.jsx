import React, { useState } from 'react'
import './GameSetup.css'

function GameSetup({ onStart }) {
  const [gameMode, setGameMode] = useState(null)
  const [playerCount, setPlayerCount] = useState(2)
  const [playerNames, setPlayerNames] = useState(['', ''])
  const [roundCount, setRoundCount] = useState(5)

  const handleModeSelect = (mode) => {
    setGameMode(mode)
    if (mode === 'single') {
      setPlayerCount(2)
      setPlayerNames(['', ''])
    } else {
      setPlayerCount(4)
      setPlayerNames(['', '', '', ''])
    }
  }

  const handlePlayerCountChange = (count) => {
    setPlayerCount(count)
    const newNames = Array(count).fill('').map((_, i) => playerNames[i] || '')
    setPlayerNames(newNames)
  }

  const handleNameChange = (index, value) => {
    const newNames = [...playerNames]
    newNames[index] = value
    setPlayerNames(newNames)
  }

  const handleStart = () => {
    if (playerNames.every(name => name.trim() !== '')) {
      onStart(gameMode, playerNames, roundCount)
    } else {
      alert('Lütfen tüm oyuncuların isimlerini girin!')
    }
  }

  return (
    <div className="game-setup">
      <div className="setup-card">
        <h1>🎮 101 Yazboz</h1>
        <p className="subtitle">Oyun modunu seçin</p>
        
        <div className="mode-selection">
          <button
            className={`mode-btn ${gameMode === 'single' ? 'active' : ''}`}
            onClick={() => handleModeSelect('single')}
          >
            <span className="mode-icon">👤</span>
            <span>Tekli Oyun</span>
          </button>
          <button
            className={`mode-btn ${gameMode === 'team' ? 'active' : ''}`}
            onClick={() => handleModeSelect('team')}
          >
            <span className="mode-icon">👥</span>
            <span>Eşli Oyun</span>
          </button>
        </div>

        {gameMode && (
          <div className="player-setup">
            <div className="player-count-selector">
              <label>Oyuncu Sayısı:</label>
              <select
                value={playerCount}
                onChange={(e) => handlePlayerCountChange(parseInt(e.target.value))}
              >
                {gameMode === 'single' ? (
                  <>
                    <option value={2}>2 Oyuncu</option>
                    <option value={3}>3 Oyuncu</option>
                    <option value={4}>4 Oyuncu</option>
                    <option value={5}>5 Oyuncu</option>
                    <option value={6}>6 Oyuncu</option>
                  </>
                ) : (
                  <>
                    <option value={4}>4 Oyuncu (2 Eş)</option>
                    <option value={6}>6 Oyuncu (3 Eş)</option>
                    <option value={8}>8 Oyuncu (4 Eş)</option>
                  </>
                )}
              </select>
            </div>

            <div className="player-names">
              <h3>Oyuncu İsimleri</h3>
              {playerNames.map((name, index) => (
                <div key={index} className="name-input-group">
                  <label>Oyuncu {index + 1}:</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => handleNameChange(index, e.target.value)}
                    placeholder={`Oyuncu ${index + 1} ismi`}
                    className="name-input"
                  />
                </div>
              ))}
            </div>

            <div className="round-count-selector">
              <label>Kaç El Oynanacak:</label>
              <select
                value={roundCount}
                onChange={(e) => setRoundCount(parseInt(e.target.value))}
              >
                <option value={3}>3 El</option>
                <option value={5}>5 El</option>
                <option value={7}>7 El</option>
                <option value={9}>9 El</option>
                <option value={11}>11 El</option>
                <option value={13}>13 El</option>
              </select>
            </div>

            <button className="start-btn" onClick={handleStart}>
              Oyunu Başlat
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default GameSetup
