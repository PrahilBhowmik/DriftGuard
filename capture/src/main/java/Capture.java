import java.sql.*;
import java.util.Properties;
import java.util.concurrent.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.debezium.engine.ChangeEvent;
import io.debezium.engine.DebeziumEngine;
import io.debezium.engine.format.Json;

public final class Capture {
    private static final String PASSWORD = System.getenv("DB_PASSWORD");
    private static final ObjectMapper JSON = new ObjectMapper();

    private static Connection connect() throws SQLException {
        return DriverManager.getConnection("jdbc:postgresql://db/driftguard", "postgres", PASSWORD);
    }

    private static void record(Connection db, ChangeEvent<String, String> event) {
        if (event.value() == null) return; // Kafka-style delete tombstone
        try {
            JsonNode value = JSON.readTree(event.value());
            JsonNode source = value.required("source");
            long tx = source.required("txId").longValue();
            if ("orders".equals(source.required("table").asText())) {
                boolean deleted = "d".equals(value.required("op").asText());
                JsonNode row = value.required(deleted ? "before" : "after");
                try (var q = db.prepareStatement("INSERT INTO dg.stage VALUES(?,?,?) ON CONFLICT(tx) DO UPDATE SET id=excluded.id,status=excluded.status")) {
                    q.setLong(1, tx);
                    q.setLong(2, row.required("id").longValue());
                    q.setString(3, deleted ? null : row.required("status").asText());
                    q.executeUpdate();
                }
            } else {
                JsonNode marker = value.required("after");
                long rev = marker.required("rev").longValue();
                try (var q = db.prepareStatement("INSERT INTO dg.inbox SELECT ?,id,status,? FROM dg.stage WHERE tx=? AND id=? ON CONFLICT(rev) DO NOTHING")) {
                    q.setLong(1, rev);
                    q.setLong(2, source.required("lsn").longValue());
                    q.setLong(3, tx);
                    q.setLong(4, marker.required("order_id").longValue());
                    q.executeUpdate();
                }
                try (var q = db.prepareStatement("SELECT 1 FROM dg.inbox WHERE rev=?")) {
                    q.setLong(1, rev);
                    try (var r = q.executeQuery()) {
                        if (!r.next()) throw new SQLException("Missing payload for revision " + rev);
                    }
                }
                try (var q = db.prepareStatement("DELETE FROM dg.stage WHERE tx=?")) {
                    q.setLong(1, tx);
                    q.executeUpdate();
                }
            }
            db.commit();
        } catch (Exception error) {
            try { db.rollback(); } catch (SQLException rollback) { error.addSuppressed(rollback); }
            throw new IllegalStateException("Could not persist captured event", error);
        }
    }

    public static void main(String[] args) throws Exception {
        Properties p = new Properties();
        p.setProperty("name", "driftguard");
        p.setProperty("connector.class", "io.debezium.connector.postgresql.PostgresConnector");
        p.setProperty("database.hostname", "db");
        p.setProperty("database.port", "5432");
        p.setProperty("database.user", "postgres");
        p.setProperty("database.password", PASSWORD);
        p.setProperty("database.dbname", "driftguard");
        p.setProperty("topic.prefix", "dg");
        p.setProperty("plugin.name", "pgoutput");
        p.setProperty("slot.name", "driftguard");
        p.setProperty("publication.name", "driftguard_pub");
        p.setProperty("publication.autocreate.mode", "disabled");
        p.setProperty("table.include.list", "src.orders,src.marker");
        p.setProperty("snapshot.mode", "no_data");
        p.setProperty("offset.storage", "org.apache.kafka.connect.storage.FileOffsetBackingStore");
        p.setProperty("offset.storage.file.filename", "/offsets/capture.dat");
        p.setProperty("offset.flush.interval.ms", "1000");
        p.setProperty("converter.schemas.enable", "false");
        p.setProperty("record.processing.order", "ORDERED");
        java.util.concurrent.atomic.AtomicBoolean success = new java.util.concurrent.atomic.AtomicBoolean();
        try (Connection intake = connect(); Connection apply = connect();
             DebeziumEngine<ChangeEvent<String,String>> engine = DebeziumEngine.create(Json.class)
                     .using(p).notifying(event -> record(intake, event))
                     .using((ok, message, error) -> {
                         success.set(ok);
                         if (!ok) System.err.println(message + " " + error);
                     }).build()) {
            intake.setAutoCommit(false);
            var worker = Executors.newSingleThreadExecutor();
            var running = worker.submit(engine);
            try (var q = apply.createStatement()) {
                while (!running.isDone()) {
                    boolean applied;
                    try (var r = q.executeQuery("SELECT dg.apply_next()")) {
                        r.next();
                        applied = r.getBoolean(1);
                    }
                    if (!applied) Thread.sleep(100);
                }
                running.get();
                if (!success.get()) throw new IllegalStateException("Capture stopped unexpectedly");
            } finally {
                engine.close();
                worker.shutdown();
            }
        }
    }
}
