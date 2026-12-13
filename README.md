# Belt

Belt is karaoke that runs in your browser. Pick a song, sing along with the words, and Belt listens and tells you how you did.

Try it at **[letsbelt.com](https://letsbelt.com)**. It works on a phone, a laptop or a TV, with nothing to install.

<p>
  <img src="docs/img/home.png" alt="Belt's home screen, with a friend's score to beat on Sweet Caroline" width="250">
  <img src="docs/img/results.png" alt="The results after singing Sweet Caroline, with how you did against your friend's score" width="250">
  <img src="docs/img/share-card.png" alt="A share card for Espresso by Sabrina Carpenter, with a sing-along score of 80" width="250">
</p>

## What you can do

- **Sing and get scored.** Belt follows your pitch live while you sing and scores you at the end.
- **Level up.** Every song earns XP. Sing once a day to keep your streak going, and one missed day a week is forgiven.
- **Share and challenge.** After a song you get a share card sized for Stories and Messages. Send it to a friend and the link opens the same song with your score to beat.
- **Party mode.** Sing with friends from anywhere, each on your own phone. You take turns, and everyone sees the scores live.
- **TV mode.** Open Belt on a laptop plugged into a TV. Friends scan a code with their phones, and the big screen shows who's singing, the words and the scores.

Songs come from a starter shelf of karaoke videos from a licensed karaoke channel on YouTube, any YouTube link you paste, or a song file of your own.

## How it's built

- Plain JavaScript modules in the browser. No framework and no build step, apart from TypeScript for the vocal coach.
- [Supabase](https://supabase.com) for sign-in, saved takes, the weekly leaderboard and the starter shelf. Every table has row-level security on.
- Hosted on GitHub Pages from this repo.
- Karaoke videos play through YouTube's own player, from licensed karaoke channels. Belt never downloads or stores their audio.
- Tests are [Playwright](https://playwright.dev) runs of the real app with a fake mic, so they can sing.

## The vocal coach

Belt is growing a vocal coach that tells you one thing you did well and one thing to work on. The idea is to measure first and only then talk.

- Your pitch is measured right in the browser by [SwiftF0](https://github.com/lars76/swift-f0), a small open-source pitch model, running on [ONNX Runtime Web](https://onnxruntime.ai).
- Plain code turns those measurements into a short list of findings, like a note held a little flat or a nice steady vibrato. Each finding is checked against a schema, and when the recording is too noisy to be sure, Belt says nothing rather than guess.
- The AI only puts findings that were already checked into friendly words. It never hears your voice, and no audio leaves your phone for coaching.

The details are in [docs/vocal-coach-spec.md](docs/vocal-coach-spec.md).

## Running it locally

It's a static site, so any web server will do:

```
python3 -m http.server 8000
```

Then open http://localhost:8000. The tests run with `python3 tests/run.py`.
