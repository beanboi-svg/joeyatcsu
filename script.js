(() => {
    const TWO_PI = Math.PI * 2;
    const randomBetween = (min, max) => min + Math.random() * (max - min);

    const stack = document.querySelector('.stack');
    if (stack) {
        const cards = [...stack.querySelectorAll('img')];
        const total = cards.length;
        let lock = false;
        let prevAngle = null;
        let suppressClick = false;
        let suppressTimer = null;

        function setRandomBackPose(card, avoidAngle = null) {
            const sign = avoidAngle !== null
                ? (avoidAngle >= 0 ? -1 : 1)
                : (Math.random() < 0.5 ? -1 : 1);
            const angle = sign * randomBetween(2.5, 7.5);

            card.style.setProperty('--rot', `${angle.toFixed(2)}deg`);
            card.style.setProperty('--tx', `${randomBetween(-5, 5).toFixed(1)}px`);
            card.style.setProperty('--ty', `${randomBetween(-4, 5).toFixed(1)}px`);
            card.dataset.rot = String(angle);
        }

        cards.forEach((card) => {
            if (card.dataset.pos !== '0') {
                setRandomBackPose(card, prevAngle);
                prevAngle = Number(card.dataset.rot);
            }
        });

        function advanceStack(top, direction = 'right') {
            if (!top || lock) return;

            lock = true;
            const shuffleClass = direction === 'left' ? 'shuffling-left' : 'shuffling';
            top.style.transform = '';
            top.classList.remove('dragging');
            top.classList.add(shuffleClass);

            setTimeout(() => {
                for (let i = 0; i < total; i++) {
                    const card = cards[i];
                    if (card !== top) {
                        card.dataset.pos = String(Number(card.dataset.pos) - 1);
                    }
                }
            }, 60);

            setTimeout(() => {
                let neighbor = null;
                for (let i = 0; i < total; i++) {
                    const card = cards[i];
                    if (card !== top && Number(card.dataset.pos) === total - 2) {
                        neighbor = card;
                        break;
                    }
                }
                setRandomBackPose(top, neighbor ? Number(neighbor.dataset.rot) : null);

                top.dataset.pos = String(total - 1);
                top.classList.remove(shuffleClass);

                setTimeout(() => {
                    lock = false;
                }, 340);
            }, 340);
        }

        stack.addEventListener('click', (event) => {
            if (suppressClick) return;
            advanceStack(event.target.closest('[data-pos="0"]'));
        });

        // Interactive horizontal swipe on the top photo (tracks finger while keeping random back card orientations)
        let dragging = false;
        let pointerId = null;
        let dragCard = null;
        let startX = 0;
        let startY = 0;
        let lastX = 0;
        let lastTime = 0;
        let velocityX = 0;
        let dragOffset = 0;
        let cachedWidth = 1;
        let lockDirection = null; // 'x' | 'y' | null
        let dragRaf = 0;

        const cancelDragRaf = () => {
            if (dragRaf) {
                cancelAnimationFrame(dragRaf);
                dragRaf = 0;
            }
        };

        const flushDragTransform = () => {
            dragRaf = 0;
            if (dragging && lockDirection === 'x' && dragCard) {
                dragCard.style.transform = `translate3d(${dragOffset.toFixed(1)}px, 0, 0)`;
            }
        };

        const resetDragState = () => {
            cancelDragRaf();
            dragging = false;
            pointerId = null;
            dragCard = null;
            dragOffset = 0;
            velocityX = 0;
            lockDirection = null;
        };

        const endDrag = () => {
            if (!dragging) return;
            const card = dragCard;
            const dx = dragOffset;
            const isRecentMove = (performance.now() - lastTime) < 100;
            const wasHorizontal = lockDirection === 'x';
            const movedEnough = Math.abs(dx) > Math.max(48, cachedWidth * 0.2);
            const flicked = isRecentMove && Math.abs(dx) > 20 && Math.abs(velocityX) > 0.35;
            const direction = dx < 0 ? 'left' : 'right';

            resetDragState();

            if (!card) return;

            if (wasHorizontal) {
                suppressClick = true;
                clearTimeout(suppressTimer);
                suppressTimer = setTimeout(() => {
                    suppressClick = false;
                }, 80);
            }

            if (wasHorizontal && (movedEnough || flicked)) {
                advanceStack(card, direction);
            } else {
                card.classList.remove('dragging');
                card.style.transform = '';
            }
        };

        stack.addEventListener('pointerdown', (event) => {
            if (lock || !event.isPrimary || event.pointerType === 'mouse') return;

            const top = event.target.closest('[data-pos="0"]');
            if (!top) return;

            dragging = true;
            pointerId = event.pointerId;
            dragCard = top;
            cachedWidth = stack.clientWidth || 1;
            startX = lastX = event.clientX;
            startY = event.clientY;
            lastTime = performance.now();
            velocityX = 0;
            dragOffset = 0;
            lockDirection = null;
        });

        stack.addEventListener('pointermove', (event) => {
            if (!dragging || event.pointerId !== pointerId || !dragCard) return;

            const dx = event.clientX - startX;
            const dy = event.clientY - startY;

            if (!lockDirection) {
                if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
                if (Math.abs(dy) > Math.abs(dx)) {
                    dragCard.classList.remove('dragging');
                    dragCard.style.transform = '';
                    resetDragState();
                    return;
                }
                lockDirection = 'x';
                dragCard.classList.add('dragging');
                try {
                    stack.setPointerCapture(event.pointerId);
                } catch (_) {
                    // Ignore capture errors on synthetic events
                }
            }

            const now = performance.now();
            const dt = now - lastTime;
            if (dt > 0) {
                velocityX = (event.clientX - lastX) / dt;
                lastX = event.clientX;
                lastTime = now;
            }

            dragOffset = dx;
            if (!dragRaf) {
                dragRaf = requestAnimationFrame(flushDragTransform);
            }
        });

        stack.addEventListener('pointerup', (event) => {
            if (event.pointerId === pointerId) endDrag();
        });

        stack.addEventListener('pointercancel', (event) => {
            if (event.pointerId === pointerId) endDrag();
        });

        // Prevent iOS Safari edge/bounce scroll from stealing horizontal card drags
        stack.addEventListener('touchmove', (event) => {
            if (dragging && lockDirection === 'x') {
                event.preventDefault();
            }
        }, { passive: false });

        // Custom desktop cursor (self-stopping rAF loop, zero idle CPU)
        const cursor = document.querySelector('.cursor');
        const isDesktop = window.matchMedia('(hover: hover) and (pointer: fine)');

        if (cursor && isDesktop.matches) {
            let targetX = 0;
            let targetY = 0;
            let currentX = 0;
            let currentY = 0;
            let rafId = 0;
            let isVisible = false;

            const render = () => {
                currentX += (targetX - currentX) * 0.22;
                currentY += (targetY - currentY) * 0.22;
                cursor.style.transform = `translate3d(${currentX.toFixed(1)}px, ${currentY.toFixed(1)}px, 0) translate(-50%, -50%)`;

                const settled = Math.abs(targetX - currentX) < 0.1 && Math.abs(targetY - currentY) < 0.1;
                if ((isVisible || !settled) && !document.hidden) {
                    rafId = requestAnimationFrame(render);
                } else {
                    rafId = 0;
                }
            };

            const startLoop = () => {
                if (!rafId && !document.hidden) {
                    rafId = requestAnimationFrame(render);
                }
            };

            stack.addEventListener('mouseenter', (event) => {
                targetX = currentX = event.clientX;
                targetY = currentY = event.clientY;
                cursor.style.transform = `translate3d(${currentX.toFixed(1)}px, ${currentY.toFixed(1)}px, 0) translate(-50%, -50%)`;
                isVisible = true;
                cursor.classList.add('is-visible');
                startLoop();
            });

            stack.addEventListener('mousemove', (event) => {
                targetX = event.clientX;
                targetY = event.clientY;
                startLoop();
            });

            stack.addEventListener('mouseleave', () => {
                isVisible = false;
                cursor.classList.remove('is-visible');
            });
        }
    }

    // New Year's confetti celebration (zero save/restore, zero steady-state allocations, pauses when hidden)
    const confettiCanvas = document.getElementById('confetti-canvas');
    if (confettiCanvas) {
        const ctx = confettiCanvas.getContext('2d');
        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const palette = [
            '#1E4D2B', // Colorado State Green
            '#C8C372'  // Colorado State Gold
        ];

        const SHAPE_RECT = 0;
        const SHAPE_STRIP = 1;
        const SHAPE_CIRCLE = 2;

        let width = 0;
        let height = 0;
        let dpr = Math.min(window.devicePixelRatio || 1, 2);
        let canvasW = 0;
        let canvasH = 0;

        const resize = () => {
            const nextW = window.innerWidth;
            const nextH = window.innerHeight;
            const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
            if (nextW === width && nextH === height && nextDpr === dpr) return false;

            width = nextW;
            height = nextH;
            dpr = nextDpr;
            canvasW = Math.floor(width * dpr);
            canvasH = Math.floor(height * dpr);
            confettiCanvas.width = canvasW;
            confettiCanvas.height = canvasH;
            return true;
        };

        resize();

        const initPiece = (p, x, y, vx, vy, isAmbient) => {
            const roll = Math.random();
            if (roll > 0.86) {
                p.shape = SHAPE_CIRCLE;
                p.w = randomBetween(2.6, 4.4);
                p.h = p.w;
            } else if (roll > 0.62) {
                p.shape = SHAPE_STRIP;
                p.w = randomBetween(3, 4.5);
                p.h = randomBetween(11, 16);
            } else {
                p.shape = SHAPE_RECT;
                p.w = randomBetween(6, 10);
                p.h = randomBetween(4, 6);
            }

            p.x = x;
            p.y = y;
            p.vx = vx;
            p.vy = vy;
            p.colorIdx = Math.floor(Math.random() * palette.length);
            p.rotation = randomBetween(0, TWO_PI);
            p.rotSpeed = randomBetween(-3.2, 3.2);
            p.tilt = randomBetween(0, TWO_PI);
            p.tiltSpeed = randomBetween(2.2, 5.4);
            p.swayAmp = randomBetween(14, 34);
            p.swayFreq = randomBetween(0.9, 2.0);
            p.phase = randomBetween(0, TWO_PI);
            p.gravity = randomBetween(48, 86);
            p.drag = randomBetween(0.96, 0.992);
            p.alpha = randomBetween(0.75, 0.96);
            p.isAmbient = isAmbient;
            return p;
        };

        const ambientCount = Math.min(72, Math.max(36, Math.floor((width * height) / 19000)));
        const pieces = [];

        const resetAmbient = (p, randomY, keepColor = false) => {
            const prevColor = p.colorIdx;
            initPiece(
                p,
                randomBetween(-10, width + 10),
                randomY ? randomBetween(-20, height) : randomBetween(-60, -12),
                randomBetween(-16, 16),
                randomBetween(28, 70),
                true
            );
            if (keepColor) p.colorIdx = prevColor;
            return p;
        };

        const drawAll = () => {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvasW, canvasH);

            let lastColorIdx = -1;
            for (let i = 0; i < pieces.length; i++) {
                const p = pieces[i];

                if (p.colorIdx !== lastColorIdx) {
                    lastColorIdx = p.colorIdx;
                    ctx.fillStyle = palette[lastColorIdx];
                }

                if (p.shape === SHAPE_CIRCLE) {
                    ctx.setTransform(dpr, 0, 0, dpr, dpr * p.x, dpr * p.y);
                    ctx.globalAlpha = p.alpha;
                    ctx.beginPath();
                    ctx.arc(0, 0, p.w, 0, TWO_PI);
                    ctx.fill();
                } else {
                    const cosR = Math.cos(p.rotation);
                    const sinR = Math.sin(p.rotation);
                    const absFlip = Math.abs(Math.cos(p.tilt));
                    const scaleY = 0.18 + absFlip * 0.82;
                    ctx.setTransform(
                        dpr * cosR,
                        dpr * sinR,
                        -dpr * sinR * scaleY,
                        dpr * cosR * scaleY,
                        dpr * p.x,
                        dpr * p.y
                    );
                    ctx.globalAlpha = p.alpha * (0.72 + absFlip * 0.28);
                    ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
                }
            }
        };

        if (prefersReducedMotion) {
            for (let i = 0; i < ambientCount; i++) {
                pieces.push(resetAmbient({}, true, false));
            }
            pieces.sort((a, b) => a.colorIdx - b.colorIdx);
            drawAll();
            window.addEventListener('resize', () => {
                if (resize()) drawAll();
            });
        } else {
            window.addEventListener('resize', resize);

            // Start completely clear — all initial confetti originates from the top corner explosions
            const burstPerSide = width < 768 ? 22 : 34;
            for (let i = 0; i < burstPerSide; i++) {
                const angleLeft = randomBetween(-0.2, 0.95);
                const speedLeft = randomBetween(180, 480);
                pieces.push(initPiece(
                    {},
                    randomBetween(0, width * 0.08),
                    randomBetween(height * 0.04, height * 0.2),
                    Math.cos(angleLeft) * speedLeft,
                    -Math.sin(angleLeft) * speedLeft * 0.4 + randomBetween(-140, 20),
                    false
                ));

                const angleRight = Math.PI - randomBetween(-0.2, 0.95);
                const speedRight = randomBetween(180, 480);
                pieces.push(initPiece(
                    {},
                    randomBetween(width * 0.92, width),
                    randomBetween(height * 0.04, height * 0.2),
                    Math.cos(angleRight) * speedRight,
                    -Math.sin(angleRight) * speedRight * 0.4 + randomBetween(-140, 20),
                    false
                ));
            }

            // Group by color to minimize canvas fillStyle switches
            pieces.sort((a, b) => a.colorIdx - b.colorIdx);

            let ambientSpawned = 0;
            let nextAmbientAt = 0.9;
            let elapsed = 0;
            let lastFrame = performance.now();
            let rafId = 0;

            const animateConfetti = (now) => {
                rafId = 0;
                if (document.hidden) return;

                const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
                lastFrame = now;
                elapsed += dt;

                const dt60 = dt * 60;
                const termLerp = Math.min(1, dt * 2.5);
                const maxX = width + 30;
                const maxY = height + 30;

                for (let i = pieces.length - 1; i >= 0; i--) {
                    const p = pieces[i];

                    if (!p.isAmbient) {
                        p.vx *= Math.pow(p.drag, dt60);
                    }
                    p.vy += p.gravity * dt;
                    if (p.vy > 115) {
                        p.vy += (115 - p.vy) * termLerp;
                    }

                    const sway = Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp;
                    p.x += (p.vx + sway) * dt;
                    p.y += p.vy * dt;
                    p.rotation += p.rotSpeed * dt;
                    p.tilt += p.tiltSpeed * dt;

                    if (p.x < -30) p.x = width + 25;
                    else if (p.x > maxX) p.x = -25;

                    if (p.y > maxY) {
                        if (p.isAmbient) {
                            resetAmbient(p, false, true);
                        } else {
                            pieces.splice(i, 1);
                        }
                    }
                }

                // After the explosion begins falling, trickle ambient confetti in from above
                if (ambientSpawned < ambientCount && elapsed >= nextAmbientAt) {
                    const p = resetAmbient({}, false, false);
                    if (p.colorIdx === 0) pieces.unshift(p);
                    else pieces.push(p);
                    ambientSpawned += 1;
                    nextAmbientAt = elapsed + randomBetween(0.06, 0.14);
                }

                drawAll();
                rafId = requestAnimationFrame(animateConfetti);
            };

            document.addEventListener('visibilitychange', () => {
                if (document.hidden) {
                    if (rafId) {
                        cancelAnimationFrame(rafId);
                        rafId = 0;
                    }
                } else if (!rafId) {
                    lastFrame = performance.now();
                    rafId = requestAnimationFrame(animateConfetti);
                }
            });

            rafId = requestAnimationFrame(animateConfetti);
        }
    }
})();
