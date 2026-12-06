FROM maven:3.9-eclipse-temurin-21
WORKDIR /app
COPY pom.xml .
RUN mvn -B -q dependency:copy-dependencies
COPY src src
RUN mvn -B -q compile
CMD ["java", "-cp", "target/classes:target/dependency/*", "Capture"]
