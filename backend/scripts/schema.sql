-- USERS
CREATE TABLE users(
    user_id SERIAL PRIMARY KEY,
    user_username VARCHAR(50) UNIQUE NOT NULL, -- login name
    user_display_name VARCHAR(100), -- shown on profile / trips
    user_password_hash VARCHAR(255), -- NULL until activated with invite code
    user_role VARCHAR(15) NOT NULL DEFAULT 'MEMBER' CHECK (user_role IN ('MEMBER','CONTRIBUTOR','ADMIN')),
    user_status VARCHAR(15) NOT NULL DEFAULT 'PENDING' CHECK (user_status IN ('PENDING','ACTIVE','SUSPENDED','REVOKED')),
    user_bio TEXT, -- short "about me" on the profile, length limited in the validator
    user_is_public BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE = other members only see display name + avatar, admin sees all
    user_contacts JSONB NOT NULL DEFAULT '[]', -- [{"type":"LINE","value":"steve99"}], the user picks what to share
    user_avatar_filename VARCHAR(64), -- random name on disk, never sent to clients. NULL = no avatar, frontend shows a default
    user_avatar_mime VARCHAR(50), -- image/jpeg, image/png, image/webp
    user_created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CAVES
CREATE TABLE caves(
    cave_id SERIAL PRIMARY KEY,
    cave_code VARCHAR(10) UNIQUE, -- MC0001
    cave_name VARCHAR(50), -- Dungeon cave
    cave_tags TEXT[], -- SRT,Intermediate,Water
    cave_exploration_status VARCHAR(25) CHECK (cave_exploration_status IN ('FINISHED','IN_EXPLORATION','FOUND_NOT_EXPLORED','UNKNOWN')), -- X = Finished | / = In exploration | O = found, but not explored | ? = not known, will turn all of these symbol into text
    cave_locality VARCHAR(50), -- Taiga Village
    cave_province VARCHAR(50), -- Lorenzstadt
    cave_synonym TEXT[], -- Creeper's cave or null
    cave_latitude DECIMAL(12,8), -- 12.12345678 will be taken from <coordinates>XX.XXXXXXXX,XX.XXXXXXXX,0</coordinates> in <placemark>
    cave_longitude DECIMAL(12,8), -- 12.12345678 will be taken from <coordinates>XX.XXXXXXXX,XX.XXXXXXXX,0</coordinates> in <placemark>
    cave_depth DECIMAL(10,4), -- 100.0m
    cave_length DECIMAL(10,4), -- 1000.00m
    cave_perspect VARCHAR(10) CHECK (cave_perspect IN ('UNKNOWN','NONE','LIMITED','BIG','GOOD')), -- UNKNOWN, NONE, LIMITED, BIG, GOOD
    cave_airflow VARCHAR(255), -- Smells like chicken or null
    cave_history TEXT, -- Steve got killed by creeper or null
    cave_position TEXT, -- How to get there
    cave_description TEXT, -- description
    cave_map_filename VARCHAR(64), -- random name on disk, never sent to clients (FR-06.04, NFR-07)
    cave_map_mime VARCHAR(50), -- image/png, image/jpeg, image/webp, application/pdf
    cave_map_size INT, -- bytes
    cave_map_source_url TEXT, -- original URL for credit (Shepton surveys), NULL for admin uploads
    cave_map_uploaded_by INT REFERENCES users(user_id), -- admin who uploaded, NULL for the import script
    cave_map_uploaded_at TIMESTAMP WITH TIME ZONE, -- NULL = no map
    cave_accessibility VARCHAR(255), -- 64 emeralds or null
    cave_geo_hydro TEXT, -- permian limestone or null
    cave_land_status VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN'
        CHECK (cave_land_status IN ('OPEN','RESTRICTED','PERMIT_REQUIRED','CLOSED','UNKNOWN')), -- anything but OPEN = warning (BRL-04)
    cave_land_status_note TEXT, -- why it's restricted, shown in the banner (FR-03.08)
    cave_difficulty VARCHAR(15) CHECK (cave_difficulty IN ('BEGINNER','INTERMEDIATE','HARD')), -- NULL = not set yet, admin sets it (BRL-09)
    cave_beginner_recommended_at TIMESTAMP WITH TIME ZONE, -- when an admin put it on the homepage beginner recommendations, NULL = not on the list
    cave_risk TEXT, -- e.g. flooding in rainy season
    cave_condition TEXT, -- current state of the cave (FR-03.07)
    cave_required_skills TEXT[], -- {SRT,Swimming}, same style as cave_tags
    cave_deleted_at TIMESTAMP WITH TIME ZONE, -- NULL = live, set = soft deleted (FR-06.03)
    cave_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() -- Add DEFAULT NOW() so it auto-populates.
);
-- Postgres doesn’t auto-update DEFAULT NOW() by default. You need a trigger. Yeah idk how it work just copied template from somewhere lol
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.cave_updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_cave_updated_at
BEFORE UPDATE ON caves
FOR EACH ROW
EXECUTE FUNCTION update_updated_at();

-- INVITE CODES
CREATE TABLE invite_codes(
    invite_id SERIAL PRIMARY KEY,
    invite_code VARCHAR(32) UNIQUE NOT NULL, -- random code admin gives to member
    invite_user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE, -- account this code activates
    invite_created_by INT REFERENCES users(user_id), -- admin who made it
    invite_expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    invite_used_at TIMESTAMP WITH TIME ZONE, -- NULL = not used yet
    invite_type VARCHAR(10) NOT NULL DEFAULT 'INVITE' CHECK (invite_type IN ('INVITE','RESET')), -- INVITE = first activation, RESET = password reset (FR-05.17)
    invite_revoked_at TIMESTAMP WITH TIME ZONE, -- NULL = not revoked, admin can revoke before use (BRL-02)
    invite_created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- TERMS OF USE
CREATE TABLE terms_versions(
    terms_id SERIAL PRIMARY KEY,
    terms_version VARCHAR(10) UNIQUE NOT NULL, -- '1.0', '1.1'
    terms_content TEXT NOT NULL, -- the terms text shown to user
    terms_published_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() -- latest one = current version
);

CREATE TABLE terms_acceptances(
    acceptance_id SERIAL PRIMARY KEY,
    acceptance_user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    acceptance_terms_id INT NOT NULL REFERENCES terms_versions(terms_id),
    acceptance_accepted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (acceptance_user_id, acceptance_terms_id) -- can't accept same version twice
);

-- CAVE IMAGES (files live in backend/uploads/caves, never in the public frontend folder: NFR-07, CON-06)
CREATE TABLE cave_images(
    image_id SERIAL PRIMARY KEY,
    image_cave_id INT NOT NULL REFERENCES caves(cave_id) ON DELETE CASCADE, -- caves are soft deleted, so this only fires on a real wipe
    image_filename VARCHAR(100) UNIQUE NOT NULL, -- random name on disk, never the user's original name
    image_mime VARCHAR(30) NOT NULL CHECK (image_mime IN ('image/jpeg','image/png','image/webp')),
    image_size INT NOT NULL, -- bytes
    image_uploaded_by INT REFERENCES users(user_id), -- admin now, contributor via change request later 
    image_created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_cave_images_cave_id ON cave_images(image_cave_id); -- cave page loads all images of one cave 
-- Admin-picked cover photo for the cave. NULL = queries fall back to the cave's oldest photo, then the frontend default
-- Added here, not in CREATE TABLE caves: cave_images doesn't exist yet up there, and it references caves itself
-- ON DELETE SET NULL: deleting that photo just drops the cover, never the cave
ALTER TABLE caves
    ADD COLUMN cave_thumbnail_image_id INT REFERENCES cave_images(image_id) ON DELETE SET NULL;

-- CHANGE REQUESTS (contributor proposes, admin approves or rejects: FR-06.05, .07)
CREATE TABLE change_requests(
    request_id SERIAL PRIMARY KEY,
    request_type VARCHAR(10) NOT NULL CHECK (request_type IN ('ADD','EDIT','DELETE')),
    request_cave_id INT REFERENCES caves(cave_id), -- cave to edit/delete, NULL for a new cave (ADD)
    request_data JSONB, -- proposed cave fields {"cave_name": "..."}, NULL for DELETE
    request_reason TEXT, -- required for DELETE, optional for the others
    request_status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (request_status IN ('PENDING','APPROVED','REJECTED')),
    request_submitted_by INT NOT NULL REFERENCES users(user_id), -- the contributor
    request_reviewed_by INT REFERENCES users(user_id), -- admin who approved/rejected 
    request_reviewed_at TIMESTAMP WITH TIME ZONE, -- NULL = not reviewed yet
    request_review_note TEXT, -- why it was rejected, required when rejecting (FR-06.11)
    request_created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT change_requests_fields_check CHECK ( -- each type must carry the fields it needs
        (request_type = 'ADD' AND request_data IS NOT NULL)
        OR (request_type = 'EDIT' AND request_cave_id IS NOT NULL AND request_data IS NOT NULL)
        OR (request_type = 'DELETE' AND request_cave_id IS NOT NULL AND request_reason IS NOT NULL)
    )
);

-- CHANGE REQUEST IMAGES (photos attached to a proposal: FR-06.06)
-- Files share backend/uploads/caves with cave_images, so approval only adds a cave_images row, no file moving
CREATE TABLE change_request_images(
    request_image_id SERIAL PRIMARY KEY,
    request_image_request_id INT NOT NULL REFERENCES change_requests(request_id) ON DELETE CASCADE,
    request_image_filename VARCHAR(100) UNIQUE NOT NULL, -- random name on disk, never sent to clients
    request_image_mime VARCHAR(30) NOT NULL CHECK (request_image_mime IN ('image/jpeg','image/png','image/webp')),
    request_image_size INT NOT NULL, -- bytes
    request_image_created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_change_request_images_request_id ON change_request_images(request_image_request_id); -- admin review loads all images of one request 

-- CAVE CHANGELOG (what changed, who, when: FR-06.08, .10). Rows are only ever added, never edited
CREATE TABLE cave_changelog(
    changelog_id SERIAL PRIMARY KEY,
    changelog_cave_id INT NOT NULL REFERENCES caves(cave_id) ON DELETE CASCADE, -- caves are soft deleted, so history survives a normal delete
    changelog_request_id INT UNIQUE REFERENCES change_requests(request_id), -- NULL = admin changed the cave directly. UNIQUE = one entry per request
    changelog_action VARCHAR(10) NOT NULL CHECK (changelog_action IN ('ADD','EDIT','DELETE','RESTORE')), -- RESTORE = admin brought back a soft-deleted cave
    changelog_changes JSONB NOT NULL DEFAULT '{}', -- {"cave_depth": {"old": 50, "new": 62}}, only the fields that changed
    changelog_images_added INT NOT NULL DEFAULT 0, -- photos published with the request, so a photo-only edit isn't an empty entry
    changelog_submitted_by INT NOT NULL REFERENCES users(user_id), -- contributor, or the admin for a direct change
    changelog_approved_by INT REFERENCES users(user_id), -- admin who approved, NULL for a direct change
    changelog_created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT cave_changelog_approver_check CHECK ( -- came from a request = must have an approver, and the other way round
        (changelog_request_id IS NULL) = (changelog_approved_by IS NULL)
    )
);

CREATE INDEX idx_cave_changelog_cave_id ON cave_changelog(changelog_cave_id); -- cave page loads one cave's history

-- CAVE VISITS (member's personal log: FR-08.01, .03, .05)
-- No UNIQUE on user + cave: visiting the same cave again is a new row
CREATE TABLE cave_visits(
    visit_id SERIAL PRIMARY KEY,
    visit_user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    visit_cave_id INT NOT NULL REFERENCES caves(cave_id) ON DELETE CASCADE, -- caves are soft deleted, so this only fires on a real wipe
    visit_date DATE NOT NULL, -- the day they went, no time. Private: only the owner sees it
    visit_note TEXT, -- optional, length limited in the validator. Private, same as the date
    visit_created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cave_visits_user_id ON cave_visits(visit_user_id); -- profile loads one user's visits
CREATE INDEX idx_cave_visits_cave_id ON cave_visits(visit_cave_id); -- cave page counts one cave's visits

-- CAVE FAVORITES (private to the owner: FR-08.02)
-- One row = this user favorited this cave. Removing a favorite deletes the row
CREATE TABLE cave_favorites(
    favorite_user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    favorite_cave_id INT NOT NULL REFERENCES caves(cave_id) ON DELETE CASCADE, -- caves are soft deleted, so this only fires on a real wipe
    favorite_created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(), -- list is sorted by this, newest first
    PRIMARY KEY (favorite_user_id, favorite_cave_id) -- same cave can't be favorited twice, and it doubles as the index for loading one user's list
);