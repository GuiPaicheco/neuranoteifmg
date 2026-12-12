alter table neuranote.profiles
    add column avatar text check (length(avatar) <= 410000);
