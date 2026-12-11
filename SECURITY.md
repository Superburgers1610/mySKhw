# Security

mySKhw holds school accounts, most of them students'. Please report security problems privately, never in a public issue:

- on GitHub: this repo's **Security** tab → **Report a vulnerability**, or
- by email: support.myskhw@gmail.com

Say what an attacker could do, and the steps or code that show it.

## What counts

Anything that lets someone read or change data they shouldn't. The most important rule in the app is completion privacy: students never see who finished an item, or when, and only a class's teachers see its roster. A way around that is a security bug, even if nothing else leaks.

## Please don't

- test against the live site with other people's accounts, or keep, copy or share anyone's data. Run your own copy instead: mock mode needs no backend, and `npx supabase start` gives you a local database with the real rules (`README.md`).
- run load tests or scanners against the live site.
