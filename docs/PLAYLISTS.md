# Design playlists

A playlist puts several designs on one display and lets the clock move through them on its own. Put the playlist on a monitor in **Settings → Display**. Clock Mode and the screensaver follow the playlist.

## Make and edit a playlist

Open **Library → Playlists**:

1. Press **New playlist**.
2. Rename it. Add designs with **Add design**.
3. Move designs with the up and down buttons, or remove one with the close button.
4. Choose the shape:
   - **Rotate**: the playlist changes design every 1, 5, 10, 15, 30 or 60 minutes.
   - **Follow the day**: each design has a start and end time in local time. Start is inclusive and end is exclusive. A window can wrap past midnight, for example 22:00 to 06:00. A gap between windows falls back to the first design in the playlist.
5. The **Next design** card shows the next design and when it changes.
6. **Delete** removes the playlist. Displays that used it go back to their normal design.

## Put it on a display

Open **Settings → Display** and pick the playlist in the display list. The list holds designs and playlists; one display shows one design or one playlist. A playlist takes the place of the design assignment and the day/night schedule for that display.

A clock window opened on that display follows the playlist. The screensaver also follows it.

## Behaviour

- **Deleted designs are skipped.** The playlist keeps its order and moves to the next design that still exists. The Library panel marks the missing row so you can remove it.
- **Resume after restart.** The last shown design and slot start are saved with the app state. A new clock continues the same rotation slot; the Library panel shows the remaining time.
- **One design is fixed.** A playlist with one design behaves like a normal design and runs no rotation timer.
- **Cross-fade.** A design change keeps the previous design under the new one while it fades in, so there is no blank frame. Both stages use the live clock service, so the time stays correct.
- **No timer without a clock.** The rotation timer lives only inside a visible Clock Mode or screensaver. It stops when the clock window closes.

## Storage and migration

Playlists live in app state next to designs and settings, with `schemaVersion: 2` on the state and `schemaVersion: 1` on each playlist. The migration id is `playlists-v1`. A save from 1.7.2 or older has no playlists; it loads with an empty playlist list, the migration id is added, and the save is written back. On Windows the whole state JSON is stored in the SQLite database (`state_extra`), so playlists survive a restart and an app update. Full backups and automatic backups include playlists.
