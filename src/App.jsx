import React, { useState } from 'react'
import './App.css'
import GameSetup from './components/GameSetup'
import GameBoard from './components/GameBoard'
import NewVersionNotice from './components/NewVersionNotice'

function App() {
  const [gameMode, setGameMode] = useState(null) // 'single' veya 'team'
  const [players, setPlayers] = useState([])
  const [rounds, setRounds] = useState([])
  const [currentRound, setCurrentRound] = useState(1)
  const [maxRounds, setMaxRounds] = useState(5)
  const [isGameFinished, setIsGameFinished] = useState(false)

  const handleGameStart = (mode, playerNames, roundCount) => {
    setGameMode(mode)
    setPlayers(playerNames.map(name => ({ name, totalScore: 0, totalPenalty: 0 })))
    setRounds([])
    setCurrentRound(1)
    setMaxRounds(roundCount)
    setIsGameFinished(false)
  }

  const handleRoundSubmit = (roundData) => {
    const newRounds = [...rounds, { round: currentRound, data: roundData }]
    setRounds(newRounds)
    
    // Toplam puanları güncelle
    const updatedPlayers = players.map((player, index) => {
      const playerData = roundData[index]
      const remainingScore = playerData.remainingScore || 0
      const penalty = playerData.penalty || 0
      
      return {
        ...player,
        totalScore: player.totalScore + remainingScore,
        totalPenalty: player.totalPenalty + penalty
      }
    })
    
    setPlayers(updatedPlayers)
    
    // Son el kontrolü
    if (currentRound >= maxRounds) {
      setIsGameFinished(true)
    } else {
      setCurrentRound(currentRound + 1)
    }
  }

  const handleReset = () => {
    setGameMode(null)
    setPlayers([])
    setRounds([])
    setCurrentRound(1)
    setMaxRounds(5)
    setIsGameFinished(false)
  }

  if (!gameMode) {
    return (
      <>
        <NewVersionNotice />
        <GameSetup onStart={handleGameStart} />
      </>
    )
  }

  return (
    <div className="app">
      <NewVersionNotice inGame />
      <GameBoard
        gameMode={gameMode}
        players={players}
        rounds={rounds}
        currentRound={currentRound}
        maxRounds={maxRounds}
        isGameFinished={isGameFinished}
        onRoundSubmit={handleRoundSubmit}
        onReset={handleReset}
      />
    </div>
  )
}

export default App
