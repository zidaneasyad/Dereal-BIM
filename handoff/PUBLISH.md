# Publish BIM Studio on bim.dereal.cc, only for the user

For Antigravity, which is signed in to the user's Cloudflare. The user asked for this on 29 December. **You publish a folder that is ready. You change no code.**

**The folder:** `C:\Users\Zidane Asyad\.gemini\antigravity\scratch\bim-studio-publish\app`, version `publish-1`. `dist` is built and was tested with the same headers. `wrangler.jsonc` says where it goes. Don't build again.

**The order matters: first the lock, then the app.** Otherwise it's open to everyone for a while.

## 0. Look first, change nothing
- Which account is signed in, and is `dereal.cc` in it? Tell the user the account's name and wait for a yes.
- Is there anything on `bim.dereal.cc` already: DNS record, Worker, Pages, tunnel? If so, stop and ask.
- Note what `dereal.cc` and `www` point to now. That is the user's own website. It must be the same at the end.

## 1. The lock: Cloudflare Access
In Zero Trust, Access, Applications: add a **self-hosted** application.
- Name `BIM Studio`, address `bim.dereal.cc`, the whole site, no path.
- **One** policy: action **Allow**, include **Emails**, with one address: the one the user gives you in chat. Nothing else: no "Everyone", no "Emails ending in", no Bypass, no Service Auth.
- Way to sign in: one-time PIN by email. The user's Google sign-in only when it's there already.
- Session: 1 month.
- Zero Trust Free. **It may ask for a payment method although it costs nothing.** Then stop: only the user decides that and types it in. Don't choose a paid plan or pay-as-you-go.

If the user doesn't want to give a card: **don't publish without the lock.** Say so and stop.

## 2. The app
From the folder above:
```powershell
npx wrangler deploy --dry-run
```
It must name `bim-studio`, the folder `dist` and nothing else. Is there already a Worker called `bim-studio`? Then stop and ask. Show the user the result, wait for a yes, then:
```powershell
npx wrangler deploy
```
This makes the address and its certificate by itself. `workers.dev` and preview addresses stay off: they would go around the lock.

## 3. Prove it
| Try | Must happen |
|---|---|
| `https://bim.dereal.cc` in a private window | Cloudflare's sign-in, nothing of the app |
| `https://bim.dereal.cc/assets/` + a file name from `dist\assets`, private window | Also the sign-in, not the file |
| Another email address in the sign-in | No code arrives, or no entry |
| The user signs in with their own address | Home page of BIM Studio |
| Draw a room, 3D, a layout, PDF | All work, no red lines in the browser's console |
| The `workers.dev` address | Doesn't exist |
| `https://dereal.cc` and `www` | Exactly as before |

One of the first three fails: **take the address off the Worker at once**, then look for the reason.

## 4. Tell the user
- In Chrome or Edge: open the address, sign in, connect the `DBIM` folder in Drive once, then "Install" for an own window.
- Projects that are only in the browser at `localhost` aren't there. Save them to Drive first.
- Don't have one project open at both addresses at the same time.

## Never
- Touch `dereal.cc`, `www`, name servers, email records or the other Worker.
- Write an email address, account number, token or key in a file or in git.
- Put a project file (`.dbim`) online.
- Type the user's password, code or card, or click through a purchase.
- Connect GitHub to Cloudflare. New versions come after Claude's review.

## When done
Write `handoff/PUBLISH-report.md` in **your own** folder `bim-studio-antigravity`: what you set, each line of the table with what you saw, and what you didn't try. Commit it on your branch, don't push.

## A next version
Claude reviews, builds and puts it in the same folder with a new tag. Then only step 2 and 3. Going back: `npx wrangler rollback`.
