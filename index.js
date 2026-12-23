var mousePos = {
    x: 0,
    y: 0,
    press: false
}

var keyboard = {
    dash: false,
    up: false,
    down: false,
    left: false,
    right: false,
    vec: [0, 0],
    toggle: true
}

var keyInfo = {
    "KeyW": ["up", [0, 1]],
    "KeyS": ["down", [0, -1]],
    "KeyA": ["left", [1, 0]],
    "KeyD": ["right", [-1, 0]],
    
}

var game = {
    gameData: {
        height: 3000,
        width: 3000,
        entities: new Set(),
        snakes: {},
    },
    addEntity: (e, net) => {
        game.gameData.entities.add(e);

        if(net){
            if(isServer) server.events.addEntity(e);
            else client.events.addEntity(e);
        }
    },
    deleteEntity: (e, net) => {
        game.gameData.entities.forEach((entity) => {
            if(e.x == entity.x && e.y == entity.y && e.type == entity.type) game.gameData.entities.delete(entity);
        });

        if(net){
            if(isServer) server.events.deleteEntity(e);
            else client.events.deleteEntity(e);
        }
    },
    addSnake: (s) => {
        game.gameData.snakes[s.id] = s;
    },
    removeSnake: (s) => {
        console.log("DELETING", s);
        delete game.gameData.snakes[s.id];
    }
}

var audio = {
    dash: new Audio("music/dash.wav"),
    eat: new Audio("music/eat.wav"),
    fail: new Audio("music/fail.wav"),
    buy: new Audio("music/buy.wav"),
    die: new Audio("music/ded.mp3"),
    kill: new Audio("music/kill.wav"),
    init: () => {
        audio.eat.volume = 0.5
    },
    play: (m) => {
        m.pause();
        m.currentTime = 0;
        m.play();
    }
}

const SNAKE_SPEED = 100
const SNAKE_DASH_SPEED = 5
const SNAKE_DASH_TIME = 0.1
const SNAKE_DASH_COOLDOWN = 0.2
const SNAKE_COST = 5
// const SNAKE_VISION = 0.4
const SNAKE_VISION = 2.5

var snake = {};

class Snake{
    constructor(x, y, name, color, id){
        this.x = x;
        this.y = y;
        this.id = id;
        this.length = 1;
        this.body = [[x,y,10]];
        this.baseSpeed = SNAKE_SPEED;
        this.speed = SNAKE_SPEED;
        this.radius = 10;
        this.dashTimer = 0;
        this.dashTime = SNAKE_DASH_TIME;
        this.lastDashWarning = 0;
        this.vision = SNAKE_VISION;
        this.prevHeading = [0, 1];
        this.name = name;
        this.snakeEntity = new SnakeEntity(x, y, id, name, color, this.body);
        this.alive = true;
    }

    update(tx) {
        if(!this.alive) return;

        let dx = canvas.width/2 - mousePos.x;
        let dy = canvas.height/2 - mousePos.y;

        if(keyboard.toggle){
            [dx, dy] = this.prevHeading;
            if(keyboard.down || keyboard.left || keyboard.right || keyboard.up) [dx, dy] = keyboard.vec;
            else keyboard.vec = [0, 0];
        }


        let scaleFactor = Math.sqrt(dx*dx + dy*dy);
        if(scaleFactor != 0){
            dx /= scaleFactor;
            dy /= scaleFactor;
        }

        this.prevHeading = [dx, dy];

        if(keyboard.dash && this.dashTimer == -SNAKE_DASH_COOLDOWN){
            if(this.length <= SNAKE_COST){
                if(Date.now() - this.lastDashWarning > this.dashTime * 1000){
                    sendNotif("Insufficent scales for Dash");
                    audio.play(audio.fail);
                    this.lastDashWarning = Date.now();
                }
            }else{
                this.setLength(this.length - SNAKE_COST);
                this.dashTimer = this.dashTime;

                triggerAnimation(scales, "flash-red 0.5s cubic-bezier(0.87, 0, 0.13, 1)");
                audio.play(audio.dash);
                sendNotif("Dash -" + SNAKE_COST + " scales");
                console.log("dashing");
            }
        }

        this.dashTimer = Math.max(-SNAKE_DASH_COOLDOWN, this.dashTimer - tx);
        if(this.dashTimer > 0){
            this.speed = this.baseSpeed * SNAKE_DASH_SPEED;
        }else this.speed = this.baseSpeed;

        this.x -= dx * this.speed * tx;
        this.y -= dy * this.speed * tx;

        this.x = Math.max(Math.min(this.x, game.gameData.width), 0);
        this.y = Math.max(Math.min(this.y, game.gameData.height), 0);

        this.snakeEntity.x = this.x;
        this.snakeEntity.y = this.y;

        this.body.unshift([this.x, this.y, this.radius]);
        this.body.pop();

        if(isServer){
            if(!(server.id in server.updates)) server.updates[server.id] = [];
            server.updates[server.id].push({x:this.x, y:this.y, r:this.radius});
        }else{
            client.events.sU();
            game.gameData.snakes[client.id] = this.snakeEntity;
        }

        game.gameData.entities.forEach((e) => {
            if(checkIntersection(e.bb, [[this.x, this.y, this.radius]])){
                game.deleteEntity(e, true);
                this.setLength(this.length + e.scale);
                audio.play(audio.eat);
                triggerAnimation(scales, "flash-green 0.5s cubic-bezier(0.87, 0, 0.13, 1)");
                sendNotif("Eat +" + e.scale + " scales");
                console.log("deleted", e);
            }
        });

        for(id in game.gameData.snakes){
            let s = game.gameData.snakes[id];
            if(s.id == this.snakeEntity.id) continue;
            if(checkSnakeIntersection(s.bb, [this.x, this.y, this.radius])){
                console.log("HIT!!", s);
                die(s);
            }
        }
    }
    setLength (length){

        if(length < this.length){
            for(; this.body.length > length; this.body.pop());
        }
        
        if(length > this.length){
            let last = this.body[this.body.length - 1];
            for(let i = this.length; i < length; i++) this.body.push(last.slice());
        }

        this.length = length;

        if(isServer){
            if(!(server.id in server.updates)) server.updates[server.id] = [];
            server.updates[server.id].push({x:this.x, y:this.y, r:this.radius, bb: this.snakeEntity.bb});
        }else{
            client.events.sA();
        }

        document.getElementById("scales").textContent = "Scales: " + (length-1);
        updatePlayerList();
    }
}


function die(killer){
    snake.alive = false;
    audio.play(audio.die);
    document.getElementById("dead").style.display = "flex";
    game.removeSnake(snake.snakeEntity);

    if(isServer){
        document.getElementById("dead-warning").style.display = "block";
        server.events.snakeDied(killer);
    }else{
        client.events.snakeDied(killer);
    }
}

// [{x, y, r}, {bb, x, y}, {}]
function updateSnake(snakeEntity, updates){
    updates.forEach((u) => {
        if("bb" in u){
            snakeEntity.bb = u.bb;
            snakeEntity.x = u.x;
            snakeEntity.y = u.y;
            updatePlayerList();
        }else{
            snakeEntity.bb.unshift([u.x, u.y, u.r]);
            snakeEntity.bb.pop();
            snakeEntity.x = u.x;
            snakeEntity.y = u.y;
        }
    });
}

function minDistanceSq(A, B, E) {
    const abX = B[0] - A[0];
    const abY = B[1] - A[1];
    const aeX = E[0] - A[0];
    const aeY = E[1] - A[1];

    const dotAE = abX * aeX + abY * aeY;
    if (dotAE <= 0) {
        return aeX * aeX + aeY * aeY;
    }

    const lenSqAB = abX * abX + abY * abY;
    if (dotAE >= lenSqAB) {
        const beX = E[0] - B[0];
        const beY = E[1] - B[1];
        return beX * beX + beY * beY;
    }

    const cross = abX * aeY - abY * aeX;
    return (cross * cross) / lenSqAB;
}

//head [x, y, r]
function checkSnakeIntersection(bb1, head){
    let found = false;

    let [x1, y1, r1] = [null, null, null];
    bb1.forEach(([x2, y2, r2]) => {
        if(found) return;
        if(x1 == null){
            [x1, y1, r1] = [x2, y2, r2];
            return;
        }

        [x1, y1, r1] = [x2, y2, r2];

        let d2 = minDistanceSq([x1, y1], [x2, y2], head);
        if(d2 < (r1 + head[2])*(r1 + head[2])){
            found = true;
        }
    })

    return found;
}

function checkIntersection(bb1, bb2){
    let found = false;
    bb1.forEach(([x1, y1, r1]) => {
        if(found) return;
        bb2.forEach(([x2, y2, r2]) => {
            if(found) return;
            let d2 = (x1-x2)*(x1-x2) + (y1-y2)*(y1-y2);
            if(d2 < (r1 + r2)*(r1 + r2)){
                found = true;
            }
        })
    })

    return found;
}

class Entity{
    constructor(x, y, bb, type){
        this.x = x;
        this.y = y;
        this.bb = bb;
        this.type = type;
    }
}

class Food extends Entity{
    constructor(x, y){
        const radius = 12
        super(x, y, [[x, y, radius]], "food");

        this.scale = 10
        this.radius = radius;
    }
}

class SuperFood extends Food{
    constructor(x, y){
        super(x, y);
        this.type = "superfood";

        this.radius = 15;
        this.scale = 30;
    }
}

class SnakeEntity extends Entity{
    constructor(x, y, id, name, color, body){
        super(x, y, body, "snake");
        this.id = id;
        this.color = color;
        this.name = name;
    }
}

var renderer = {
    food: (e, tx, ctx, canvas) => {
        ctx.fillStyle = "rgb(227, 204, 0)";
        ctx.strokeStyle = "";
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, 2*Math.PI, 0);
        ctx.fill();
    },
    superfood: (e, tx, ctx, canvas) => {
        ctx.strokeStyle = "";
        ctx.fillStyle = "rgb(0, 38, 227)";
        ctx.beginPath();
        ctx.moveTo(e.x-e.radius, e.y-e.radius);
        ctx.lineTo(e.x-e.radius, e.y+e.radius);
        ctx.lineTo(e.x+e.radius, e.y+e.radius);
        ctx.lineTo(e.x+e.radius, e.y-e.radius);
        ctx.lineTo(e.x-e.radius, e.y-e.radius);
        ctx.fill();
    },
    snake: (e, tx, ctx, canvas) => {
        ctx.strokeStyle = e.color;
        ctx.lineWidth = e.bb[0][2]*2;
        ctx.lineCap = "round";
        ctx.fillStyle = "";
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        e.bb.forEach(([x, y, r]) => {
            ctx.lineTo(x, y);
        })
        ctx.stroke();
    }

}

function initilize(){
    localStorage.setItem("color", colorInput.value);
    let [x, y] = [Math.floor(Math.random() * game.gameData.width), Math.floor(Math.random() * game.gameData.width)];
    snake = new Snake(x, y, document.getElementById("nameInput").value, document.getElementById("colorInput").value, isServer ? server.id : client.id);
    game.addSnake(snake.snakeEntity);
    snake.setLength(20);
    
    if(isServer){
        for(let i = game.gameData.entities.size; i < 150; i++){
            let [x, y] = [Math.floor(Math.random() * game.gameData.width), Math.floor(Math.random() * game.gameData.width)];
            if(Math.random() < 0.6){
                game.addEntity(new Food(x, y), true);
            }else{
                game.addEntity(new SuperFood(x, y), true);
            }
        }
    }

    audio.init();
    updatePlayerList();
    
}

function update(tx){
    snake.update(tx);
    // console.log(keyboard.vec);
    if(isServer) {
        server.events.sU();
        for(let i = game.gameData.entities.size; i < 150; i++){
            let [x, y] = [Math.floor(Math.random() * game.gameData.width), Math.floor(Math.random() * game.gameData.width)];
            if(Math.random() < 0.6){
                game.addEntity(new Food(x, y), true);
            }else{
                game.addEntity(new SuperFood(x, y), true);
            }
        }
    }

    
}

var scale = 2;

const WALL_THICK = 2000;

function render(tx){
    
    var canvas = document.getElementById("canvas");
    var ctx = canvas.getContext("2d");

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    ctx.fillStyle = "rgb(41, 41, 41)";
    // ctx.fillRect(0, 0, game.gameData.width, game.gameData.height);
    ctx.fillRect(-WALL_THICK, -WALL_THICK, WALL_THICK, game.gameData.height + 2* WALL_THICK);
    ctx.fillRect(-WALL_THICK, -WALL_THICK, game.gameData.width + 2*WALL_THICK, WALL_THICK);
    ctx.fillRect(0, game.gameData.height, game.gameData.width + 2*WALL_THICK, WALL_THICK);
    ctx.fillRect(game.gameData.width, 0, WALL_THICK, game.gameData.height + 2*WALL_THICK);

    // snake.render(tx, ctx, canvas);

    game.gameData.entities.forEach((e) => renderer[e.type](e, tx, ctx, canvas));
    for(id in game.gameData.snakes) renderer.snake(game.gameData.snakes[id], tx, ctx, canvas);

    ctx.setTransform(snake.vision, 0, 0, snake.vision, -snake.x * snake.vision + canvas.width / 2, -snake.y * snake.vision + canvas.height / 2);
    canvas.style.backgroundPosition = -snake.x / window.devicePixelRatio * snake.vision + "px " + -snake.y / window.devicePixelRatio * snake.vision + "px";
    canvas.style.backgroundSize = 100 * snake.vision + "px " + 100 * snake.vision + "px";
    // console.log(tx);
}

function startGame() {
    initilize();

    if(!isServer) client.events.snakeCreate();

    prevTime = Date.now();

    setInterval(() => {
        curTime = Date.now();
        update((curTime - prevTime)/1000);
        render((curTime - prevTime)/1000);

        prevTime = curTime;

    }, 1000/60);
}

window.addEventListener("load", () => {
    var canvas = document.getElementById("canvas");

    canvas.style.width = window.innerWidth + "px";
    canvas.style.height = window.innerHeight + "px";

    canvas.width = window.innerWidth * window.devicePixelRatio;
    canvas.height = window.innerHeight * window.devicePixelRatio;

    canvas.addEventListener("mousemove", (e) => {
        if(!mousePos.press) return;
        mousePos.x = e.offsetX * window.devicePixelRatio;
        mousePos.y = e.offsetY * window.devicePixelRatio;
    });

    canvas.addEventListener("mousedown", (e) => {
        mousePos.press = true;
        mousePos.x = e.offsetX * window.devicePixelRatio;
        mousePos.y = e.offsetY * window.devicePixelRatio;
    })

    canvas.addEventListener("mouseup", (e) => {
        mousePos.press = false;
    });

    document.addEventListener("keydown", (e) => {
        if(e.code == "Space") keyboard.dash = true;

        if(e.code in keyInfo && !keyboard[keyInfo[e.code][0]]){
            keyboard[keyInfo[e.code][0]] = true;
            
            keyboard.vec = [0,0];
            for(key in keyInfo){
                if(keyboard[keyInfo[key][0]]){
                    keyboard.vec[0] += keyInfo[key][1][0];
                    keyboard.vec[1] += keyInfo[key][1][1];
                }
            }

            if(keyboard.vec[0] == 0 && keyboard.vec[1] == 0) {
                keyboard.vec = keyInfo[e.code][1];
                console.log("test");
            }
        }
        // console.log(e.code);
    });

    document.addEventListener("keyup", (e) => {
        if(e.code == "Space") keyboard.dash = false;
        if(e.code in keyInfo && keyboard[keyInfo[e.code][0]]){
            keyboard[keyInfo[e.code][0]] = false;

            keyboard.vec = [0,0];
            for(key in keyInfo){
                if(keyboard[keyInfo[key][0]]){
                    keyboard.vec[0] += keyInfo[key][1][0];
                    keyboard.vec[1] += keyInfo[key][1][1];
                }
            }
        }
    });

    //make buttons untabbable
    let buttons = document.getElementsByTagName("button");

    for (var i = 0; i < buttons.length; i++) {
        var button = buttons[i];
        button.setAttribute("tabindex","-1");
    }

    document.querySelectorAll("button").forEach( function(item) {
        item.addEventListener('focus', function() {
            this.blur();
        })
    });

    if(localStorage.getItem("color") == null) localStorage.setItem("color", "hsl(" + 360 * Math.random() + ',' +
             (90 + 10 * Math.random()) + '%,' + 
             (45 + 10 * Math.random()) + '%)');
    colorInput.value = localStorage.getItem("color");
});

window.addEventListener("resize", () => {
    var canvas = document.getElementById("canvas");

    canvas.style.width = window.screen.width + "px";
    canvas.style.height = window.screen.height + "px";

    canvas.width = window.screen.width * window.devicePixelRatio;
    canvas.height = window.screen.height * window.devicePixelRatio;

    console.log("changedsize", canvas.width, canvas.height);
    render(1/60)
});


function triggerAnimation(elem, anim){
    elem.style.animation = ""
    elem.offsetHeight;
    elem.style.animation = anim;
}

function sendNotif(msg){
    let notifList = document.getElementById("notif").children[0];

    let ul = document.createElement("ul");
    ul.innerText = msg;
    notifList.appendChild(ul);
    if(notifList.children.length > 3) notifList.removeChild(notifList.children[0]);
}

function updatePlayerList(){
    document.getElementById("pList").innerHTML = "";
    for(id in game.gameData.snakes){
        let ul = document.createElement("ul");
        ul.textContent = (game.gameData.snakes[id].bb.length-1) + " | " + game.gameData.snakes[id].name;
        let div = document.createElement("div");
        ul.appendChild(div);
        div.style.backgroundColor = game.gameData.snakes[id].color;
        document.getElementById("pList").appendChild(ul);
    }
}

var shoppy = {
    speed: [120, () => {
        snake.baseSpeed += 20;
        snake.speed = snake.baseSpeed;
        document.getElementById("speed").textContent = "Speed: " + snake.speed;
        triggerAnimation(speed, "flash 0.5s cubic-bezier(0.87, 0, 0.13, 1)")
    }, "Speed +20"],
    vision: [100, () => {
        snake.vision *= 0.95
        document.getElementById("vision").textContent = "Vision: " + (SNAKE_VISION/snake.vision).toFixed(2) + "x";
        triggerAnimation(vision, "flash 0.5s cubic-bezier(0.87, 0, 0.13, 1)")
    }, "Vision +5%"],
    dash: [100, () => {
        snake.dashTime += 0.05
        document.getElementById("dash").textContent = "Dash: " + (snake.dashTime).toFixed(2) + "s";
        triggerAnimation(dash, "flash 0.5s cubic-bezier(0.87, 0, 0.13, 1)")
    }, "Dash +0.05s"]
}

function shop(s){
    console.log(s);

    [price, f, notif] = shoppy[s];
    
    if(snake.length > price){
        snake.setLength(snake.length-price);
        audio.play(audio.buy);
        sendNotif(notif);
        f();
    }else{
        sendNotif("Insufficent Scales for " + s);
        audio.play(audio.fail);
    }
}

function toggleControl(){
    keyboard.toggle = !keyboard.toggle;
    controlToggle.textContent = keyboard.toggle ? "Keyboard" : "Mouse";
    console.log(snake.toggle);
}

function respawn(){
    initilize()
    document.getElementById("dead").style.display = "none";
    if(isServer) server.events.snakeCreate();
    else client.events.snakeCreate();
}

//netoworking

var client = {
    peer: null,
    id: null,
    serverId: null,
    con: null,
    eventHandler:{
        game: (data) => {
            console.log("recived game data");
            game.gameData = data.game;
            game.gameData.entities = new Set(game.gameData.entities);

            document.getElementById("login-div").style.display = "none";
            startGame();
        },
        snakeCreate: (data) => {
            sendNotif(data.snakeEntity.name + " joined!");
            if(!(data.snakeEntity in game.gameData.snakes)) game.addSnake(data.snakeEntity); 
            updatePlayerList();
        },
        sU: (data) => {
            for(id in data.u){
                if(id == client.id || !id in game.gameData.snakes) continue;
                updateSnake(game.gameData.snakes[id], data.u[id]);
            }
        },
        addEntity: (data) => {
            game.addEntity(data.e, false);
        },
        deleteEntity: (data) => {
            game.deleteEntity(data.e, false);
        },
        snakeDied: (data) => {
            sendNotif(data.killer.name + " killed " + data.snakeEntity.name + "!");
            game.removeSnake(data.snakeEntity);
            if(data.killer.id == snake.id){
                snake.setLength(snake.length + 100);
                sendNotif("Kill +100 scales");
                audio.play(audio.kill);

            }
            updatePlayerList();
        },
        snakeDisconnect: (data) => {
            sendNotif(game.gameData.snakes[data.id].name + " disconnected");
            delete game.gameData.snakes[data.id];
            updatePlayerList();
        }
    },
    events: {
        ready: ()=>{client.con.send({event:"ready"})},
        snakeCreate: () => {client.con.send({
            event: "snakeCreate",
            snakeEntity: snake.snakeEntity
        })},
        sU: () => {
            client.con.send({event: "sU", x: snake.x, y: snake.y, r: snake.radius});
        },
        sA: () => {
            client.con.send({event: "sA", x: snake.x, y: snake.y, r: snake.radius, bb: snake.snakeEntity.bb});
        },
        addEntity: (e) => {
            client.con.send({event: "addEntity", e:e});
        },
        deleteEntity: (e) => {
            client.con.send({event: "deleteEntity", e:e});
        },
        snakeDied: (killer) => {
            client.con.send({
                event: "snakeDied",
                snakeEntity: snake.snakeEntity,
                killer: killer
            })
        }
    }
};
var server = {
    peer: null,
    id: null,
    clients: new Set(),
    updates: {},
    ready: new Set(),
    eventHandler:{
        ready: (con, data) => {
            server.events.game(con);
        },
        snakeCreate: (con, data) => {
            sendNotif(data.snakeEntity.name + " joined!");
            game.addSnake(data.snakeEntity);
            console.log(server.clients);
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({event:"snakeCreate", snakeEntity: data.snakeEntity});
            });
            updatePlayerList();
        },
        snakeDied: (con, data) => {
            sendNotif(data.killer.name + " killed " + data.snakeEntity.name + "!");
            game.removeSnake(data.snakeEntity);
            if(data.killer.id == snake.id){
                snake.setLength(snake.length + 100);
                sendNotif("Kill +100 scales");
                audio.play(audio.kill);

            }
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({
                    event: "snakeDied",
                    snakeEntity: data.snakeEntity,
                    killer: data.killer
                });
            });
            updatePlayerList();
        },
        sU: (con, data) => {
            updateSnake(game.gameData.snakes[con.peer], [data]);
            if(!(con.peer in server.updates)) server.updates[con.peer] = [];
            server.updates[con.peer].push({x: data.x, y:data.y, r:data.r});
        },
        sA: (con, data) => {
            updateSnake(game.gameData.snakes[con.peer], [data]);
            if(!(con.peer in server.updates)) server.updates[con.peer] = [];
            server.updates[con.peer].push({x: data.x, y:data.y, r:data.r, bb:data.bb});
            updatePlayerList();
        },
        addEntity: (con, data) => {
            game.addEntity(data.e, false);
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer)) || c.peer == con.peer) return;
                c.send({event:"addEntity", e: e});
            });
        },
        deleteEntity: (con, data) => {
            game.deleteEntity(data.e, false);
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer)) || c.peer == con.peer) return;
                c.send({event:"deleteEntity", e: e});
            });
        }
    },
    events: {
        game: (con) => {
            let gameData = {...game.gameData};
            gameData.entities = Array.from(gameData.entities);
            con.send({
                event: "game",
                game: gameData
            })
            server.ready.add(con.peer);
        },
        snakeCreate: () => {
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({event:"snakeCreate", snakeEntity: snake.snakeEntity});
            });
        }, 
        sU: () => {
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({event:"sU", u: server.updates});
            });
            server.updates = {};
        },
        addEntity: (e) => {
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({event:"addEntity", e: e});
            });
        },
        deleteEntity: (e) => {
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({event:"deleteEntity", e: e});
            });
        },
        snakeDied: (killer) => {
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({event:"snakeDied", snakeEntity: snake.snakeEntity, killer:killer});
            });
        },
        snakeDisconnect: (id) => {
            server.clients.forEach((c) => {
                if(!(server.ready.has(c.peer))) return;
                c.send({event:"snakeDisconnect", id: id});
            });
        }
    }
};

var isServer = false;

function startServer(){
    isServer = true;
    console.log("starting server");
    server.peer = new Peer((Math.random() + 1).toString(36).substring(5));
    server.peer.on("open", function (id) {
        console.log("My peer ID is: " + id);
        server.id = id;
        code.innerText = server.id;

        document.getElementById("login-div").style.display = "none";
        startGame();
    });

    server.peer.on("connection", function (con) {
        server.clients.add(con);

        con.on("data", function (data) {
            // console.log("reciverd: ", data);
            con.send("hihi");

            if(typeof(data) == "object" && "event" in data){
                if(data.event != "sU") console.log(data);
                server.eventHandler[data.event](con, data);
            }
        });
        con.send("hello");

        con.on("close", function () {
            console.log("DISCONNECTED!!");
            server.clients.delete(con);
            server.ready.delete(con.peer);

            server.events.snakeDisconnect(con.peer);  
            sendNotif(game.gameData.snakes[con.peer].name + " disconnected");
            delete game.gameData.snakes[con.peer];
            updatePlayerList()          
        })

        con.on("error", function (err) {
            console.error("error", err);
            console.log("DISCONNECTED!!");
            server.clients.delete(con);
            server.ready.delete(con.peer);

            server.events.snakeDisconnect(con.peer);  
            sendNotif(game.gameData.snakes[con.peer].name + " disconnected");
            delete game.gameData.snakes[con.peer];
            updatePlayerList()     
        })
    });

    
}

function startClient(){
    isServer = false;
    client.serverId = prompt("Enter room code");

    code.innerText = client.serverId;

    client.peer = new Peer((Math.random() + 1).toString(36).substring(5));
    client.peer.on("open", function(id) {
        client.con = client.peer.connect(client.serverId);
        client.id = id;

        client.con.on("open", function () {
            console.log("connected!");
            client.events.ready();
        });

        client.con.on("data", function (data) {
            // console.log("Received", data);

            if(typeof(data) == "object" && "event" in data){
                if(data.event != "sU") console.log(data);
                client.eventHandler[data.event](data);
            }
        });

        client.con.on("close", function () {
            alert("Connection closed! reloading");
            window.location.reload();
        })

        client.con.on("error", function (err) {
            console.error("error", err);
        })
    })
}