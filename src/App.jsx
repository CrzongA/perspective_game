import Game from './game/Game.jsx';
import { sLevel } from './game/levels.js';

export default function App() {
  return <Game level={sLevel} />;
}
