# FEATURE_ROADMAP.md
ThamCentral, inspired by AllTrails and thecrag

────────────────────────────────

## V1 — MVP (Note: schema is based on old version, might have to be changed)

### Core Data
- Import KMZ → convert → store in database
- Cave schema:
  - name
  - region
  - coordinates
  - length
  - depth
  - description
  - SRT flag / difficulty / Betas(manual)
  - Tags

### Map & Discovery
- Interactive map with cave markers
- Click marker → cave detail page
- Search by cave name
- Basic filters:
  - region
  - length
  - depth
  - difficulty / SRT / Betas / Tags

### Cave Detail Page
- Technical information
- Description
- Last updated
- (optional) 1–3 photos
- nearby caves

### Admin Panel
- Edit cave data
- Add / update caves
- Main dataset admin (me and trusted cavers)

### Trip Tool (Safety Document Generator)
- Select cave
- Trip name
- Date
- Meeting point
- Leader + contact
- Callout time
- Plan text
- Generate printable PDF

### Beginner Guide
- “Recommended for beginners” list
- Based on manual difficulty field

### Home page
- Big ass search bar
- Select region
- Top 10 longest caves
- Top 10 deepest caves
- Recommendations - Beginners, worthing visiting etc.

────────────────────────────────

## V2 

### Accounts & Roles
- User registration & login
- Roles:
  - admin
  - trusted contributor
  - normal user

### Cave Page Contributions
- Submit data correction
- Photo uploads
- Edit request with approval flow
- Change history

### Changelog System
- Dedicated cave_changelog table (cave_code, changed_by, changed_at, field_name, old_value, new_value, change_type)
- Auto-log on every admin add/edit/delete
- Changelog view in admin panel
- Public changelog per cave on detail page
- Generate summary report (X added, Y removed, Z modified between dates)

### Trip System (Digital)
- Create trip
- Invite users
- Accept / decline invite
- Participant list

### Trip Status Lifecycle
- OPEN INVITE 
- ONGOING  (with callout time)
- COMPLETED 

### Bulletin Board
Display:

[Trip Name] — OPEN INVITE  
[Trip Name] — ONGOING — CALLOUT 18:00  
[Trip Name] — COMPLETED  

### Per-Trip Page
- Plan details
- Team members
- Leader
- Callout time

### Cave Detail Page additions
- Seasonal warning field (e.g. "avoid June–October, flash flood risk")
- Static emergency contact per cave (nearest park ranger number)

### Trip PDF Generator additions
- Emergency hotline reference card (1155, 1669, escalation order)
- Personal emergency contact field
- Callout buffer nudge/reminder text

### Beginner Guide additions
- Gear checklist (3 light sources, knee pads, gloves, lighter for CO2)
- SRT gear buying guide (cheapest options, group order tip for shipping)
- Dry caves only filter/badge for absolute beginners
- Safety basics section (rainy season, bad air warning signs)

### New: Emergency Contact Reference Page
- Static page: 1155 vs 1669 vs park office — who to call first
- English language availability notes per service
- How Thai rescue escalation works (provincial plan → ambulance → helicopter)
- Honest caveat: no formal cave rescue team in Thailand

### User Account additions 
- Save/bookmark favourite caves (requires user account)

────────────────────────────────

## V3 

### User Expedition Profile
- Caves completed (verified by trip leader)
- Trip history
- Skills:
  - SRT
  - horizontal
  - rigging
  - bolting
  - survey
- Region / activity focus

### Trust Model
- Leader endorsement
- Verified participation records
- Experience level (calculated)

────────────────────────────────

## V4 — BIODIVERSITY & RESEARCH DATA

### Fauna Integration
- Fauna list per cave
- Species ↔ cave relationship

### Book Digitization Pipeline
- Scan → PDF → text extraction (Python)
- Transform → JSON / PostgreSQL
- Data validation workflow

### Research Features
- Biodiversity search
- Region biodiversity view



### Field Use
- Mobile-first UI
- Offline trip access

### External Integration
- Public API
- Research data access
