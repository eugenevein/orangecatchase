export class Game {
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.width = 800;
        this.height = 600;
        this.canvas.width = this.width;
        this.canvas.height = this.height;

        this.lastTime = 0;
        this.isPlaying = false;
        this.score = 0;
        this.totalMice = 8;

        // Input state
        this.keys = {
            ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false,
            w: false, s: false, a: false, d: false
        };

        // Entities
        this.player = null;
        this.mice = [];
        this.obstacles = [];

        // Assets
        this.assets = {};
        this.assetsLoaded = 0;
        this.totalAssets = 0;

        // Bindings
        this.startBtn = document.getElementById('start-btn');
        this.restartBtn = document.getElementById('restart-btn');
        this.startScreen = document.getElementById('start-screen');
        this.gameOverScreen = document.getElementById('game-over-screen');
        this.scoreEl = document.getElementById('score');
        this.totalMiceEl = document.getElementById('total-mice');
        this.gameOverMessage = document.getElementById('game-over-message');

        this.startBtn.addEventListener('click', () => this.start());
        this.restartBtn.addEventListener('click', () => this.start());

        // Difficulty handling
        this.difficulty = 'medium'; // Default
        this.diffBtns = document.querySelectorAll('.diff-btn');

        // Sync all buttons
        this.updateDifficultyUI();

        this.diffBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.difficulty = btn.dataset.diff;
                this.updateDifficultyUI();
            });
        });

        window.addEventListener('keydown', e => this.keys[e.key] = true);
        window.addEventListener('keyup', e => this.keys[e.key] = false);

        this.loadAssets();
    }

    loadAssets() {
        const assetList = [
            { name: 'cat', src: 'assets/cat.png' },
            { name: 'cat_run_1', src: 'assets/cat_run_1.png' },
            { name: 'cat_run_2', src: 'assets/cat_run_2.png' },
            { name: 'dog', src: 'assets/dog.png' },
            { name: 'dog_run_1', src: 'assets/dog_run_1.png' },
            { name: 'dog_run_2', src: 'assets/dog_run_2.png' },
            { name: 'mouse', src: 'assets/mouse.png' },
            { name: 'table', src: 'assets/table_wood.png' },
            { name: 'plate', src: 'assets/plate.png' },
            { name: 'cup', src: 'assets/cup.png' },
            { name: 'knife', src: 'assets/knife.png' }
        ];
        this.totalAssets = assetList.length;

        assetList.forEach(asset => {
            const img = new Image();
            img.src = asset.src;
            img.onload = () => {
                // Process image to remove white background
                if (asset.name !== 'table') { // Don't process background texture
                    createImageBitmap(img).then(bitmap => {
                        const canvas = document.createElement('canvas');
                        canvas.width = bitmap.width;
                        canvas.height = bitmap.height;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(bitmap, 0, 0);

                        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                        const data = imageData.data;

                        for (let i = 0; i < data.length; i += 4) {
                            const r = data[i];
                            const g = data[i + 1];
                            const b = data[i + 2];
                            // If pixel is close to white, make it transparent
                            if (r > 240 && g > 240 && b > 240) {
                                data[i + 3] = 0;
                            }
                        }

                        ctx.putImageData(imageData, 0, 0);
                        const processedImg = new Image();
                        processedImg.src = canvas.toDataURL();
                        processedImg.onload = () => {
                            this.assets[asset.name] = processedImg;
                            this.assetsLoaded++;
                            if (this.assetsLoaded === this.totalAssets) {
                                console.log('All assets loaded and processed');
                            }
                        };
                    });
                } else {
                    this.assets[asset.name] = img;
                    this.assetsLoaded++;
                    if (this.assetsLoaded === this.totalAssets) {
                        console.log('All assets loaded');
                    }
                }
            };
            img.onerror = () => {
                console.warn(`Failed to load ${asset.src}`);
                this.assetsLoaded++;
            }
        });
    }

    start() {
        this.isPlaying = true;
        this.score = 0;
        this.updateScoreUI();
        this.startScreen.classList.add('hidden');
        this.startScreen.classList.remove('active');
        this.gameOverScreen.classList.add('hidden');
        this.gameOverScreen.classList.remove('active');

        this.initEntities();
        this.lastTime = performance.now();
        requestAnimationFrame(ts => this.loop(ts));
    }

    initEntities() {
        // Player
        this.player = {
            x: this.width / 2,
            y: this.height / 2,
            width: 64,
            height: 64,
            speed: 400,
            hitbox: { x: 10, y: 10, w: 44, h: 44 },
            angle: 0,
            bobTimer: 0,
            frameTimer: 0,
            frameIndex: 0,
            isMoving: false
        };

        // Dog Enemy
        let dogSpeed = 160; // Medium default
        if (this.difficulty === 'easy') dogSpeed = 100;
        if (this.difficulty === 'hard') dogSpeed = 220;

        this.dog = {
            x: 50, // Start far from center
            y: 50,
            width: 70, // Slightly bigger than cat
            height: 70,
            speed: dogSpeed,
            hitbox: { x: 10, y: 10, w: 50, h: 50 },
            angle: 0,
            frameTimer: 0,
            frameIndex: 0,
            isMoving: false
        };

        // Particles
        this.particles = [];

        // Obstacles
        this.obstacles = [];
        // Define specific hitboxes for better collision (especially for thin objects like knife)
        const OBSTACLE_CONFIG = {
            'plate': { width: 64, height: 64, hitbox: { x: 4, y: 4, w: 56, h: 56 } },
            'cup': { width: 48, height: 48, hitbox: { x: 10, y: 10, w: 28, h: 28 } },
            'knife': { width: 32, height: 96, hitbox: { x: 8, y: 10, w: 16, h: 76 } } // Made knife thinner and longer
        };
        const obstacleTypes = ['plate', 'cup', 'knife'];

        for (let i = 0; i < 8; i++) { // Increased count slightly as some are smaller
            const type = obstacleTypes[Math.floor(Math.random() * obstacleTypes.length)];
            const config = OBSTACLE_CONFIG[type];

            let obs = {
                type: type,
                x: Math.random() * (this.width - config.width),
                y: Math.random() * (this.height - config.height),
                width: config.width,
                height: config.height,
                hitbox: config.hitbox
            };
            // Simple overlap check to avoid spawning on player or dog
            if (this.checkCollision(this.player, obs) || this.checkCollision(this.dog, obs)) {
                i--; // Retry
                continue;
            }
            this.obstacles.push(obs);
        }

        // Mice
        this.mice = [];
        for (let i = 0; i < this.totalMice; i++) {
            this.spawnMouse();
        }
        this.totalMiceEl.textContent = this.totalMice;
    }

    spawnMouse() {
        let mouse = {
            x: Math.random() * (this.width - 40),
            y: Math.random() * (this.height - 40),
            width: 40,
            height: 40,
            speed: 150 + Math.random() * 100,
            dx: Math.random() < 0.5 ? 1 : -1,
            dy: Math.random() < 0.5 ? 1 : -1,
            changeDirTimer: 0,
            active: true,
            angle: 0,
            bobTimer: Math.random() * 10
        };
        // Ensure not spawning on player, dog or obstacles
        if (this.checkCollision(this.player, mouse) || this.checkCollision(this.dog, mouse) || this.obstacles.some(obs => this.checkCollision(mouse, obs))) {
            return this.spawnMouse(); // Retry
        }
        this.mice.push(mouse);
    }

    spawnParticles(x, y, color) {
        for (let i = 0; i < 10; i++) {
            this.particles.push({
                x: x,
                y: y,
                vx: (Math.random() - 0.5) * 300,
                vy: (Math.random() - 0.5) * 300,
                life: 1.0,
                color: color,
                size: Math.random() * 5 + 2
            });
        }
    }

    update(dt) {
        if (!this.isPlaying) return;

        // Player Movement
        let dx = 0;
        let dy = 0;
        if (this.keys.ArrowUp || this.keys.w) dy = -1;
        if (this.keys.ArrowDown || this.keys.s) dy = 1;
        if (this.keys.ArrowLeft || this.keys.a) dx = -1;
        if (this.keys.ArrowRight || this.keys.d) dx = 1;

        // Normalize diagonal movement
        if (dx !== 0 && dy !== 0) {
            const length = Math.sqrt(dx * dx + dy * dy);
            dx /= length;
            dy /= length;
        }

        // Update Player Angle and Animation
        if (dx !== 0 || dy !== 0) {
            this.player.isMoving = true;
            this.player.angle = Math.atan2(dy, dx);
            // this.player.bobTimer += dt * 15; // Disable bobbing for player in favor of frame anim

            // Frame animation
            this.player.frameTimer += dt;
            if (this.player.frameTimer > 0.1) { // Switch frame every 0.1s
                this.player.frameIndex = (this.player.frameIndex + 1) % 2;
                this.player.frameTimer = 0;
            }
        } else {
            this.player.isMoving = false;
            this.player.bobTimer = 0;
            this.player.frameIndex = 0; // Reset to standing frame (using cat.png as base or run_1?)
            // Let's use 'cat' as idle and run_1/run_2 as running.
        }

        const nextX = this.player.x + dx * this.player.speed * dt;
        const nextY = this.player.y + dy * this.player.speed * dt;

        // Boundary checks
        let canMoveX = nextX >= 0 && nextX + this.player.width <= this.width;
        let canMoveY = nextY >= 0 && nextY + this.player.height <= this.height;

        // Obstacle collision for player
        const playerRectX = { ...this.player, x: nextX };
        const playerRectY = { ...this.player, y: nextY };

        if (this.obstacles.some(obs => this.checkCollision(playerRectX, obs))) canMoveX = false;
        if (this.obstacles.some(obs => this.checkCollision(playerRectY, obs))) canMoveY = false;

        if (canMoveX) this.player.x = nextX;
        if (canMoveY) this.player.y = nextY;

        // Dog Logic (Chase Player)
        let dogDx = this.player.x - this.dog.x;
        let dogDy = this.player.y - this.dog.y;
        const distToPlayer = Math.hypot(dogDx, dogDy);

        if (distToPlayer > 0) {
            dogDx /= distToPlayer;
            dogDy /= distToPlayer;

            this.dog.isMoving = true;
            this.dog.angle = Math.atan2(dogDy, dogDx);

            // Dog Animation
            this.dog.frameTimer += dt;
            if (this.dog.frameTimer > 0.1) {
                this.dog.frameIndex = (this.dog.frameIndex + 1) % 2;
                this.dog.frameTimer = 0;
            }

            const nextDogX = this.dog.x + dogDx * this.dog.speed * dt;
            const nextDogY = this.dog.y + dogDy * this.dog.speed * dt;

            // Dog Obstacle Collision (Simple slide)
            let dogCanMoveX = true;
            let dogCanMoveY = true;
            const dogRectX = { ...this.dog, x: nextDogX };
            const dogRectY = { ...this.dog, y: nextDogY };

            if (this.obstacles.some(obs => this.checkCollision(dogRectX, obs))) dogCanMoveX = false;
            if (this.obstacles.some(obs => this.checkCollision(dogRectY, obs))) dogCanMoveY = false;

            if (dogCanMoveX) this.dog.x = nextDogX;
            if (dogCanMoveY) this.dog.y = nextDogY;
        } else {
            this.dog.isMoving = false;
            this.dog.frameIndex = 0;
        }

        // Dog catches Player
        if (this.checkCollision(this.player, this.dog)) {
            this.gameOver(false); // Lose
            return;
        }

        // Mice Logic
        this.mice.forEach(mouse => {
            if (!mouse.active) return;

            // Change direction randomly
            mouse.changeDirTimer -= dt;
            if (mouse.changeDirTimer <= 0) {
                mouse.dx = Math.random() * 2 - 1;
                mouse.dy = Math.random() * 2 - 1;
                mouse.changeDirTimer = 1 + Math.random() * 2;
            }

            // Flee from player if close
            const distToPlayer = Math.hypot((this.player.x - mouse.x), (this.player.y - mouse.y));
            if (distToPlayer < 150) {
                mouse.dx = (mouse.x - this.player.x) / distToPlayer;
                mouse.dy = (mouse.y - this.player.y) / distToPlayer;
            }

            // Normalize
            const len = Math.hypot(mouse.dx, mouse.dy);
            if (len > 0) {
                mouse.dx /= len;
                mouse.dy /= len;
            }

            // Update Mouse Angle and Bobbing
            if (len > 0) {
                mouse.angle = Math.atan2(mouse.dy, mouse.dx);
                mouse.bobTimer += dt * 10;
            }

            let mx = mouse.x + mouse.dx * mouse.speed * dt;
            let my = mouse.y + mouse.dy * mouse.speed * dt;

            // Bounce off walls
            if (mx < 0 || mx + mouse.width > this.width) {
                mouse.dx *= -1;
                mx = mouse.x;
            }
            if (my < 0 || my + mouse.height > this.height) {
                mouse.dy *= -1;
                my = mouse.y;
            }

            // Obstacle collision for mice (simple bounce)
            if (this.obstacles.some(obs => this.checkCollision({ ...mouse, x: mx, y: my }, obs))) {
                mouse.dx *= -1;
                mouse.dy *= -1;
            } else {
                mouse.x = mx;
                mouse.y = my;
            }

            // Catch check
            if (this.checkCollision(this.player, mouse)) {
                mouse.active = false;
                this.score++;
                this.updateScoreUI();
                this.spawnParticles(mouse.x + mouse.width / 2, mouse.y + mouse.height / 2, '#ff9f43'); // Orange particles
                if (this.score >= this.totalMice) {
                    this.gameOver(true);
                }
            }
        });

        // Update Particles
        for (let i = this.particles.length - 1; i >= 0; i--) {
            let p = this.particles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt * 2;
            if (p.life <= 0) {
                this.particles.splice(i, 1);
            }
        }
    }

    checkCollision(rect1, rect2) {
        // Simple AABB
        // Adjust hitboxes slightly for better feel if needed
        const r1x = rect1.x + (rect1.hitbox?.x || 0);
        const r1y = rect1.y + (rect1.hitbox?.y || 0);
        const r1w = rect1.hitbox?.w || rect1.width;
        const r1h = rect1.hitbox?.h || rect1.height;

        const r2x = rect2.x + (rect2.hitbox?.x || 0);
        const r2y = rect2.y + (rect2.hitbox?.y || 0);
        const r2w = rect2.hitbox?.w || rect2.width;
        const r2h = rect2.hitbox?.h || rect2.height;

        return (
            r1x < r2x + r2w &&
            r1x + r1w > r2x &&
            r1y < r2y + r2h &&
            r1y + r1h > r2y
        );
    }

    drawEntity(entity, imgName, fallbackColor) {
        this.ctx.save();

        // Center of entity
        const cx = entity.x + entity.width / 2;
        const cy = entity.y + entity.height / 2;

        this.ctx.translate(cx, cy);

        // Rotate
        if (entity.angle !== undefined) {
            this.ctx.rotate(entity.angle);
        }

        // Bobbing (scale) - Only for mice now, or if bobTimer is set
        if (entity.bobTimer !== undefined && entity.bobTimer !== 0) {
            const scale = 1 + Math.sin(entity.bobTimer) * 0.1;
            this.ctx.scale(scale, scale);
        }

        // Determine image to draw
        let drawImgName = imgName;
        if (imgName === 'cat' && entity.isMoving) {
            // Cycle frames
            drawImgName = entity.frameIndex === 0 ? 'cat_run_1' : 'cat_run_2';
        }
        if (imgName === 'dog' && entity.isMoving) {
            drawImgName = entity.frameIndex === 0 ? 'dog_run_1' : 'dog_run_2';
        }

        // Draw centered
        if (this.assets[drawImgName]) {
            this.ctx.rotate(Math.PI / 2);
            this.ctx.drawImage(this.assets[drawImgName], -entity.width / 2, -entity.height / 2, entity.width, entity.height);
        } else if (this.assets[imgName]) {
            // Fallback to base image if run frames missing
            this.ctx.rotate(Math.PI / 2);
            this.ctx.drawImage(this.assets[imgName], -entity.width / 2, -entity.height / 2, entity.width, entity.height);
        } else {
            this.ctx.fillStyle = fallbackColor;
            this.ctx.fillRect(-entity.width / 2, -entity.height / 2, entity.width, entity.height);
        }

        this.ctx.restore();
    }

    draw() {
        // Clear screen
        this.ctx.fillStyle = '#dcdde1';
        this.ctx.fillRect(0, 0, this.width, this.height);

        // Draw background
        if (this.assets['table']) {
            this.ctx.drawImage(this.assets['table'], 0, 0, this.width, this.height);
        }

        // Draw Obstacles
        this.obstacles.forEach(obs => {
            if (this.assets[obs.type]) {
                this.ctx.drawImage(this.assets[obs.type], obs.x, obs.y, obs.width, obs.height);
            } else {
                this.ctx.fillStyle = 'brown';
                this.ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
            }
        });

        // Draw Mice
        this.mice.forEach(mouse => {
            if (!mouse.active) return;
            this.drawEntity(mouse, 'mouse', 'grey');
        });

        // Draw Particles
        this.particles.forEach(p => {
            this.ctx.globalAlpha = p.life;
            this.ctx.fillStyle = p.color;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.globalAlpha = 1.0;
        });

        // Draw Player
        this.drawEntity(this.player, 'cat', 'orange');

        // Draw Dog
        this.drawEntity(this.dog, 'dog', 'brown');
    }

    loop(timestamp) {
        if (!this.isPlaying) return;
        const dt = (timestamp - this.lastTime) / 1000;
        this.lastTime = timestamp;

        this.update(dt);
        this.draw();

        requestAnimationFrame(ts => this.loop(ts));
    }

    updateScoreUI() {
        this.scoreEl.textContent = this.score;
    }

    updateDifficultyUI() {
        this.diffBtns.forEach(btn => {
            if (btn.dataset.diff === this.difficulty) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });
    }

    gameOver(win) {
        this.isPlaying = false;
        this.gameOverScreen.classList.remove('hidden');
        this.gameOverScreen.classList.add('active');
        this.gameOverMessage.textContent = win ? "You caught all the mice! Yummy!" : "The dog caught you! Run!";
    }
}

window.addEventListener('DOMContentLoaded', () => {
    window.game = new Game();
});
