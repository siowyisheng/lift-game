import './style.css';
import { Game } from './ui/game';

const game = new Game(document.getElementById('app')!);
void game.start();
// Handy for poking at the simulation from the browser console.
(window as unknown as { game: Game }).game = game;
