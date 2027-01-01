(() => {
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
})();
