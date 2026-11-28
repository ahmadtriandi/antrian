#!/bin/bash
set -e
cd /var/www/antrian
php artisan down || true
git pull origin main
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
chown -R www-data:www-data storage bootstrap/cache
supervisorctl restart antrian-reverb
php artisan up
echo "Update selesai ?"
