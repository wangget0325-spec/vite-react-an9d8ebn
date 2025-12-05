import React, { useState, useEffect } from 'react';
import { RefreshCw, Trophy, Info, Users, Globe, Copy, ArrowLeft, Loader2 } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, onSnapshot, updateDoc, getDoc } from 'firebase/firestore';

// --- 1. 你的 Firebase 配置 ---
// 确保这些信息和你 Firebase 控制台里的一致
const firebaseConfig = {
  apiKey: "AIzaSyCkeZyHhbZKjnIzbHBoZECL-iDyMrmH3eo",
  authDomain: "shuai-game.firebaseapp.com",
  projectId: "shuai-game",
  storageBucket: "shuai-game.firebasestorage.app",
  messagingSenderId: "274183084074",
  appId: "1:274183084074:web:e0cf240d9842bdcf0c8b53"
};

// --- 2. 初始化 Firebase ---
let app, auth, db;
try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
} catch (error) {
  console.error("Firebase 初始化失败:", error);
}

const APP_ID = "shuai-gobang-v1"; 
const BOARD_SIZE = 15;

const GobangGame = () => {
  // --- 状态定义 ---
  const [board, setBoard] = useState(
    Array(BOARD_SIZE).fill(null).map(() => Array(BOARD_SIZE).fill(null))
  );
  const [isBlackNext, setIsBlackNext] = useState(true);
  const [winner, setWinner] = useState(null);
  const [winningLine, setWinningLine] = useState([]);
  const [lastMove, setLastMove] = useState(null);

  // 联机状态
  const [user, setUser] = useState(null);
  const [gameMode, setGameMode] = useState('menu'); 
  const [roomId, setRoomId] = useState('');
  const [joinIdInput, setJoinIdInput] = useState('');
  const [playerRole, setPlayerRole] = useState(null); 
  const [onlineStatus, setOnlineStatus] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);

  // --- Auth 初始化 ---
  useEffect(() => {
    if (!auth) return;
    signInAnonymously(auth).catch((error) => {
      console.error("Auth error:", error);
      if (error.code === 'auth/operation-not-allowed') {
        alert("请在 Firebase 控制台 Authentication 设置中开启 'Anonymous' (匿名) 登录！");
      }
    });
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      if (u) setUser(u);
    });
    return () => unsubscribe();
  }, []);

  // --- 实时数据监听 ---
  useEffect(() => {
    if (gameMode !== 'online-game' || !roomId || !user || !db) return;

    const roomRef = doc(db, 'artifacts', APP_ID, 'public', 'data', 'gobang_rooms', roomId);
    
    const unsubscribe = onSnapshot(roomRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const loadedBoard = JSON.parse(data.boardJson);
        
        setBoard(loadedBoard);
        setIsBlackNext(data.isBlackNext);
        setWinner(data.winner);
        setWinningLine(data.winningLine || []);
        setLastMove(data.lastMove);
        
        if (playerRole === 'black' && data.whitePlayerId) {
          setOnlineStatus('connected');
        } else if (playerRole === 'white') {
          setOnlineStatus('connected');
        } else {
          setOnlineStatus('waiting');
        }
      }
    }, (error) => {
      console.error("Sync error:", error);
      if (error.code === 'permission-denied') {
        alert("权限不足：请去 Firebase Console -> Firestore Database -> Rules，将规则改为 allow read, write: if true;");
      }
    });

    return () => unsubscribe();
  }, [gameMode, roomId, user, playerRole]);

  // --- 核心逻辑 ---
  const checkWinner = (currentBoard, row, col, player) => {
    const directions = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let [dr, dc] of directions) {
      let count = 1;
      let line = [{ r: row, c: col }];
      for (let i = 1; i < 5; i++) {
        const r = row + dr * i;
        const c = col + dc * i;
        if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && currentBoard[r][c] === player) {
          count++;
          line.push({ r, c });
        } else break;
      }
      for (let i = 1; i < 5; i++) {
        const r = row - dr * i;
        const c = col - dc * i;
        if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && currentBoard[r][c] === player) {
          count++;
          line.push({ r, c });
        } else break;
      }
      if (count >= 5) return line;
    }
    return null;
  };

  const handleSquareClick = async (row, col) => {
    if (winner || board[row][col]) return;

    if (gameMode === 'online-game') {
      if (onlineStatus !== 'connected') return;
      if (playerRole === 'black' && !isBlackNext) return;
      if (playerRole === 'white' && isBlackNext) return;
    }

    const currentPlayer = isBlackNext ? 'black' : 'white';
    const newBoard = board.map(r => [...r]);
    newBoard[row][col] = currentPlayer;

    const winLine = checkWinner(newBoard, row, col, currentPlayer);
    const finalWinner = winLine ? currentPlayer : (newBoard.flat().every(c => c) ? 'draw' : null);

    setBoard(newBoard);
    setLastMove({ row, col });
    if (winLine) setWinningLine(winLine);
    if (finalWinner) setWinner(finalWinner);
    if (!finalWinner) setIsBlackNext(!isBlackNext);

    if (gameMode === 'online-game' && roomId && db) {
      const roomRef = doc(db, 'artifacts', APP_ID, 'public', 'data', 'gobang_rooms', roomId);
      try {
        await updateDoc(roomRef, {
          boardJson: JSON.stringify(newBoard),
          isBlackNext: !finalWinner ? !isBlackNext : isBlackNext,
          winner: finalWinner,
          winningLine: winLine || [],
          lastMove: { row, col }
        });
      } catch (e) {
        console.error("Move update failed", e);
      }
    }
  };

  const resetGame = async () => {
    const emptyBoard = Array(BOARD_SIZE).fill(null).map(() => Array(BOARD_SIZE).fill(null));
    setBoard(emptyBoard);
    setIsBlackNext(true);
    setWinner(null);
    setWinningLine([]);
    setLastMove(null);

    if (gameMode === 'online-game' && roomId && db) {
       const roomRef = doc(db, 'artifacts', APP_ID, 'public', 'data', 'gobang_rooms', roomId);
       await updateDoc(roomRef, {
          boardJson: JSON.stringify(emptyBoard),
          isBlackNext: true,
          winner: null,
          winningLine: [],
          lastMove: null
       });
    }
  };

  const createRoom = async () => {
    if (!user || !db) return;
    setIsLoading(true);
    try {
      const newRoomId = Math.random().toString(36).substring(2, 8).toUpperCase();
      const emptyBoard = Array(BOARD_SIZE).fill(null).map(() => Array(BOARD_SIZE).fill(null));
      const roomRef = doc(db, 'artifacts', APP_ID, 'public', 'data', 'gobang_rooms', newRoomId);
      
      await setDoc(roomRef, {
        hostId: user.uid,
        whitePlayerId: null,
        boardJson: JSON.stringify(emptyBoard),
        isBlackNext: true,
        winner: null,
        lastMove: null,
        createdAt: Date.now()
      });

      setRoomId(newRoomId);
      setPlayerRole('black');
      setOnlineStatus('waiting');
      setGameMode('online-game');
      setBoard(emptyBoard);
      setIsBlackNext(true);
      setWinner(null);
      setWinningLine([]);
      setLastMove(null);
    } catch (e) {
      console.error("Create room failed", e);
      alert("创建失败。请检查：1. Firestore 是否创建了数据库？ 2. 规则是否是 Test Mode？");
    }
    setIsLoading(false);
  };

  const joinRoom = async () => {
    if (!user || !joinIdInput || !db) return;
    setIsLoading(true);
    try {
      const idToJoin = joinIdInput.trim().toUpperCase();
      const roomRef = doc(db, 'artifacts', APP_ID, 'public', 'data', 'gobang_rooms', idToJoin);
      const docSnap = await getDoc(roomRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.whitePlayerId && data.whitePlayerId !== user.uid) {
          alert("房间已满！");
          setIsLoading(false);
          return;
        }
        await updateDoc(roomRef, { whitePlayerId: user.uid });
        setRoomId(idToJoin);
        setPlayerRole('white');
        setOnlineStatus('connected');
        setGameMode('online-game');
        setBoard(JSON.parse(data.boardJson));
        setIsBlackNext(data.isBlackNext);
        setWinner(data.winner);
        setLastMove(data.lastMove);
      } else {
        alert("房间不存在");
      }
    } catch (e) {
      console.error("Join failed", e);
      alert("加入失败，请重试");
    }
    setIsLoading(false);
  };

  const copyRoomId = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(roomId);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    } else {
      // 兼容 StackBlitz iframe 的复制
      const textArea = document.createElement("textarea");
      textArea.value = roomId;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    }
  };

  const isMyTurn = () => {
    if (gameMode !== 'online-game') return true;
    if (playerRole === 'black' && isBlackNext) return true;
    if (playerRole === 'white' && !isBlackNext) return true;
    return false;
  };

  if (gameMode === 'menu') {
    return (
      <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-center p-4">
        <h1 className="text-5xl font-bold text-stone-800 mb-8 tracking-wider">五子棋</h1>
        <div className="flex flex-col gap-4 w-full max-w-sm">
          <button onClick={() => { setGameMode('local'); setPlayerRole(null); resetGame(); }} className="flex items-center gap-4 p-6 bg-white rounded-xl shadow-lg border-2 border-stone-200 hover:border-stone-800 transition-all">
            <div className="bg-stone-100 p-3 rounded-full"><Users size={32} /></div>
            <div className="text-left"><h3 className="text-xl font-bold">本地对战</h3><p className="text-stone-500 text-sm">同屏双人</p></div>
          </button>
          <button onClick={() => setGameMode('online-lobby')} className="flex items-center gap-4 p-6 bg-stone-800 text-white rounded-xl shadow-lg hover:bg-stone-700 transition-all">
            <div className="bg-stone-700 p-3 rounded-full"><Globe size={32} /></div>
            <div className="text-left"><h3 className="text-xl font-bold">在线联机</h3><p className="text-stone-300 text-sm">远程对战</p></div>
          </button>
        </div>
      </div>
    );
  }

  if (gameMode === 'online-lobby') {
    return (
      <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white p-6 rounded-xl shadow-xl">
          <button onClick={() => setGameMode('menu')} className="flex items-center gap-2 mb-6 text-stone-500 hover:text-stone-800"><ArrowLeft size={20} /> 返回</button>
          <h2 className="text-2xl font-bold mb-6">在线大厅</h2>
          <div className="space-y-6">
            <div className="bg-amber-50 p-3 rounded text-sm text-amber-900">
               <strong>提示：</strong> 创建后，将<strong className="text-red-600">网址</strong>和<strong className="text-red-600">房间号</strong>发给朋友。
            </div>
            <button onClick={createRoom} disabled={isLoading} className="w-full py-4 bg-stone-800 text-white rounded-lg font-bold flex justify-center items-center gap-2">
              {isLoading ? <Loader2 className="animate-spin" /> : '创建新房间'}
            </button>
            <div className="flex items-center"><div className="flex-grow border-t"></div><span className="mx-4 text-stone-400">或</span><div className="flex-grow border-t"></div></div>
            <div className="flex gap-2">
              <input type="text" placeholder="输入房间号" value={joinIdInput} onChange={(e) => setJoinIdInput(e.target.value)} className="flex-1 px-4 py-3 rounded-lg border border-stone-300 uppercase" />
              <button onClick={joinRoom} disabled={isLoading || !joinIdInput} className="px-6 bg-amber-600 text-white rounded-lg font-bold">加入</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 flex flex-col items-center py-8 font-sans select-none">
      <div className="mb-4 text-center">
        <h1 className="text-3xl font-bold text-stone-800">五子棋</h1>
        {gameMode === 'online-game' && (
          <div className="mt-2 flex flex-col gap-2 items-center">
             <div className="bg-white px-4 py-2 rounded-full shadow-sm flex items-center gap-2 border">
                <span className="text-stone-500 text-sm">房间号:</span>
                <span className="font-mono font-bold text-lg">{roomId}</span>
                <button onClick={copyRoomId} className="text-stone-400 hover:text-stone-700">
                   {copyFeedback ? <span className="text-green-600 text-xs">已复制</span> : <Copy size={16} />}
                </button>
             </div>
             <div className={`px-3 py-1 rounded text-xs font-bold text-white ${onlineStatus === 'connected' ? 'bg-green-500' : 'bg-amber-500'}`}>
                {onlineStatus === 'connected' ? '对手已连接' : '等待对手...'}
             </div>
          </div>
        )}
      </div>

      <div className="w-full max-w-lg bg-white rounded-xl shadow p-4 mb-4 flex justify-between items-center border">
        <div className={`px-4 py-2 rounded-lg font-bold flex items-center gap-2 ${!winner && isBlackNext ? 'bg-stone-900 text-white' : 'text-stone-400 bg-stone-100'}`}>
          <div className="w-3 h-3 rounded-full bg-stone-900 border border-stone-600"></div> 黑方
        </div>
        <div className={`px-4 py-2 rounded-lg font-bold flex items-center gap-2 ${!winner && !isBlackNext ? 'bg-amber-100 text-amber-900 border border-amber-200' : 'text-stone-400 bg-stone-100'}`}>
          <div className="w-3 h-3 rounded-full bg-white border border-stone-300"></div> 白方
        </div>
      </div>

      <div className={`relative p-2 bg-amber-800 rounded shadow-2xl ${gameMode === 'online-game' && onlineStatus !== 'connected' ? 'opacity-80' : ''}`}>
        <div className="bg-[#eecfa1] p-2 rounded border border-amber-900/30">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${BOARD_SIZE}, minmax(0, 1fr))`, width: 'min(90vw, 600px)', height: 'min(90vw, 600px)' }}>
            {board.map((row, r) => row.map((cell, c) => {
              const isStar = (r===7&&c===7)||((r===3||r===11)&&(c===3||c===11));
              return (
                <div key={`${r}-${c}`} className="relative flex justify-center items-center cursor-pointer" onClick={() => handleSquareClick(r, c)}>
                  <div className={`absolute bg-stone-800 h-px w-full z-0 ${c===0?'left-1/2 w-1/2':''} ${c===BOARD_SIZE-1?'right-1/2 w-1/2':''}`} />
                  <div className={`absolute bg-stone-800 w-px h-full z-0 ${r===0?'top-1/2 h-1/2':''} ${r===BOARD_SIZE-1?'bottom-1/2 h-1/2':''}`} />
                  {isStar && !cell && <div className="absolute w-1.5 h-1.5 bg-stone-800 rounded-full z-0" />}
                  {cell && (
                    <div className={`w-[85%] h-[85%] rounded-full shadow-lg z-10 
                      ${cell === 'black' ? 'bg-gradient-to-br from-stone-700 to-black' : 'bg-gradient-to-br from-white to-stone-200'}
                      ${lastMove?.row === r && lastMove?.col === c && !winner ? 'ring-2 ring-red-500' : ''}
                      ${winningLine.some(p => p.r === r && p.c === c) ? 'ring-4 ring-green-500 animate-pulse' : ''}
                    `}></div>
                  )}
                  {!cell && isMyTurn() && onlineStatus !== 'waiting' && <div className="absolute inset-0 z-20 hover:bg-black/10 rounded-full scale-50 opacity-0 hover:opacity-100" />}
                </div>
              );
            }))}
          </div>
        </div>
      </div>
      
      <button onClick={resetGame} disabled={gameMode === 'online-game' && !winner} className="mt-6 flex items-center gap-2 px-6 py-3 bg-stone-800 text-white rounded-full font-bold shadow-lg disabled:opacity-50">
        <RefreshCw size={20} /> {winner ? '再来一局' : '重新开始'}
      </button>
    </div>
  );
};
export default GobangGame;