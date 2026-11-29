use std::time::Instant;

fn show(frames: Vec<Vec<u8>>) -> Vec<String> {
    frames
        .into_iter()
        .map(|frame| String::from_utf8_lossy(&frame).into_owned())
        .collect()
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let context = zmq::Context::new();
    let mut args = std::env::args().skip(1);
    match args.next().as_deref().unwrap_or("request") {
        "request" => {
            let endpoint =
                std::env::var("LAB_REP_ENDPOINT").unwrap_or_else(|_| "tcp://127.0.0.1:5555".into());
            let frames = args.collect::<Vec<_>>();
            let socket = context.socket(zmq::REQ)?;
            socket.set_linger(0)?;
            socket.set_ipv6(true)?;
            socket.set_immediate(true)?;
            socket.set_sndtimeo(2500)?;
            socket.set_rcvtimeo(2500)?;
            socket.connect(&endpoint)?;
            let start = Instant::now();
            if frames.is_empty() {
                socket.send("{\"command\":\"ping\"}", 0)?;
            } else {
                socket.send_multipart(frames.iter().map(String::as_bytes), 0)?;
            }
            println!(
                "{} ms {:?}",
                start.elapsed().as_millis(),
                show(socket.recv_multipart(0)?)
            );
        }
        "subscribe" => {
            let endpoint =
                std::env::var("LAB_PUB_ENDPOINT").unwrap_or_else(|_| "tcp://127.0.0.1:5556".into());
            let prefix = args.next().unwrap_or_default();
            let socket = context.socket(zmq::SUB)?;
            socket.set_linger(0)?;
            socket.set_ipv6(true)?;
            socket.set_rcvtimeo(5000)?;
            socket.set_subscribe(prefix.as_bytes())?;
            socket.connect(&endpoint)?;
            for _ in 0..5 {
                println!("{:?}", show(socket.recv_multipart(0)?));
            }
        }
        _ => {
            return Err(
                "Usage: bun run lab:client request [frames...] | subscribe [topic-prefix]".into(),
            )
        }
    }
    Ok(())
}
