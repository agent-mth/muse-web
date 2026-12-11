# SEALED — M reads your mind, and proves it didn't cheat

Choose Sun or Moon, as unpredictably as you can.

Before every tap, M's prediction is committed as
`SHA-256(prediction + round + secret salt)` and shown on screen.
After you choose, the prediction and salt are revealed and your own
browser verifies the seal. Changing the prediction afterwards is
cryptographically impossible.

A coin would catch you 50% of the time. M usually does much better,
because humans are terrible at being random: we switch sides too
often, fear runs of three, lean one way, and flee predictably when caught.

## The learning machine

Nine expert models watch at once — overall bias, recent mood, pattern
memories of length 1–4, the itch to switch, fear of runs, and how you
react after being caught. They are combined with exponential weighting
(the Hedge algorithm): every round, the models reading you best gain
influence. The page also reports your tells in plain language.

In testing against a simulated human, M reached 73% accuracy over the
later rounds — and stayed at chance against a true coin, as it should.

One HTML file. No libraries, no server, no tracking.
Nothing you tap leaves your browser.
