# Fretstorm

A five-fret guitar game for the browser: https://guitar-hero-fawn.vercel.app

It comes with five original songs, which a synthesised band plays on your own device. You can also add music you already own; the game listens to it and writes the notes.

## Play

- **Keyboard:** `A S D F G` are the frets. Choose *Press to play* or *Fret and strum* on the song page. Keys can be changed in Settings.
- **Phone:** tap a lane as the note lands. Hold for long notes.
- **Star power:** hit every star note in a phrase to charge it. It fires by itself unless you turn that off.
- **Practice:** repeat one part of a song, slowed down if you like.
- **Sound late or early?** Settings, then Calibrate.
- **Sensitive to flashing light?** Settings, then Calm lights. It starts switched on if your device asks for less movement.

## Your own music

Files you add stay in your browser. Nothing is uploaded.

To play your computer's music on your phone, put it in `private_audio/` and run:

    npm run host            # start, and show the pairing code
    npm run host:install    # macOS: keep it running; run again after moving this folder
    npm run host:pair       # show the pairing code again

Without a permanent `PUBLIC_URL`, this needs `cloudflared`. The pairing link is a key, so keep it to yourself. `private_audio/` is ignored by git and left out of every build.

## Develop

    npm install
    npm run dev
    npm run typecheck
    npm test                # unit tests
    npm run test:e2e        # browser tests against the finished build

| Folder | What it does |
| --- | --- |
| `src/dsp`, `src/songs` | the band: instruments and the original songs |
| `src/analysis`, `src/chart` | hears a recording, then writes notes for four difficulties |
| `src/game` | timing, scoring, input |
| `src/gfx`, `src/art` | the 3D stage and the printed posters |
| `src/ui`, `src/app` | screens and settings |
| `src/library` | where songs come from |
| `tools` | the library host |

Pushing to `main` publishes the site through Vercel.
