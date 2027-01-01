# Audio

Trim a recording or a video soundtrack, apply an effect, mix two tracks and match the loudness that video sites, podcasts and broadcasters ask for in your browser.

## Cut a voice clip

1. Choose **Trim audio → Open audio or video** and pick a file up to 40 MB. You can also start with **Edit audio** on a [Text to speech](speech.md) result.
2. Listen to the source under the waveform. For an eight-second passage that begins two seconds in, set **Start** to 2 and **End** to 10.
3. Adjust **Volume**, turn on **Fade edges** and choose **Preview selection** to hear the edited section.
4. For a noisy recording, switch to **Effects**, try **Reduce rumble** and adjust **Amount**. Keep the selection within three minutes. Stay in **Effects** to include it when saving. Returning to **Trim audio** bypasses the effect.
5. Set **Loudness** if the clip should play as loud as others. See [match the loudness](#match-the-loudness).
6. Choose **Export WAV**, **Save to Files** or **Add to mix**.

## Layer a second recording

In **Mix**, set **Mix length** to 12 seconds. Add the voice clip on one track and a recording of room sounds on the other with **Add audio**. Set the voice **Offset** to 1 second so the room sounds begin first. Lower the room track’s **Volume** and choose **Play mix** to check the balance.

The mix can last 1–90 seconds. Each imported track can be up to 45 seconds long. **Record** captures up to 30 seconds with microphone permission. The mix is temporary, so choose **Download mix WAV** or **Save mix to Files** before closing the tab.

## Match the loudness

Recordings made at different levels make people reach for the volume button. **Loudness** measures how loud the whole selection sounds and moves it to a common level, in LUFS.

| Choice | Level | Use it for |
| --- | --- | --- |
| **Music and video streaming** | −14 LUFS | YouTube, Spotify and similar sites |
| **Podcast and voice** | −16 LUFS | Podcast episodes, narration and lessons |
| **Broadcast, EBU R 128** | −23 LUFS | European radio and television |

1. In **Trim audio** or **Effects**, choose **Check loudness** to read the current level and peak.
2. Choose a level under **Loudness**. **Volume** is locked, because the match sets the final level.
3. Choose **Preview selection**. The line below shows the level before and after.
4. Export, save or send the selection as usual. It keeps the matched level.

In **Mix** and in the **Sound** panel of a [video sequence](video.md), **Loudness** applies to both tracks together in the WAV and the video. Playback in the editor stays at your track volumes.

Peaks stay at about −1 dBTP, which leaves room for MP3, AAC and Opus encoding. When a quiet recording has a few loud moments, a limiter lowers them by up to 10 dB. If the level still can't be reached, the line says so and the result stays a little quieter. Selections need at least 0.4 seconds of sound and can last up to 10 minutes. Nothing is uploaded.

The [measurement](../../src/tools/loudness.js) follows [ITU-R BS.1770-4](https://www.itu.int/rec/R-REC-BS.1770), with its gating for quiet passages.

[Open Audio](https://imagine-art.github.io/OpenKrea/#audio) · [All tools](README.md)
